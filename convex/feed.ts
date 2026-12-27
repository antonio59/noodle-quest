import { mutation, query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import { playerFromSession } from "./model/auth";
import { isAllowedGiphyUrl } from "./model/giphy";
import { PASS_AND_PLAY_GAMES, describeMatchNames, isValidSeatName } from "./model/matchSummary";

const MAX_POST_LENGTH = 2000;

// Chat-like rows from before a player joined stay hidden. gif_url is the
// GIF type the composer writes; gif is the older alias.
const HISTORY_GATED_TYPES = new Set(["chat", "gif", "gif_url", "sticker"]);

function visibleToViewer(post: { type: string; createdAt: number }, viewerCreatedAt: number): boolean {
  if (!HISTORY_GATED_TYPES.has(post.type)) return true;
  return post.createdAt >= viewerCreatedAt;
}

const CLIENT_POST_TYPES = v.union(
  v.literal("chat"),
  v.literal("gif_url"),
  v.literal("sticker"),
);

export const createPost = mutation({
  args: {
    sessionToken: v.string(),
    type: CLIENT_POST_TYPES,
    content: v.string(),
    gameId: v.optional(v.string()),
    gameName: v.optional(v.string()),
    gameEmoji: v.optional(v.string()),
    stage: v.optional(v.number()),
    stars: v.optional(v.number()),
    replyToId: v.optional(v.id("feed")),
  },
  handler: async (ctx, args) => {
    const author = await playerFromSession(ctx, args.sessionToken);
    if (!author) return { error: "Not signed in." };
    // Kid mode keeps chat activity-only; the UI hides the composer, this
    // stops a direct API call from getting round it.
    if (author.kidMode) return { error: "Chat is switched off in kid mode." };
    if (args.content.length === 0 || args.content.length > MAX_POST_LENGTH) {
      return { error: "Message must be 1-2000 characters." };
    }
    if (args.type === "gif_url" && !isAllowedGiphyUrl(args.content)) {
      return { error: "GIF must be an https Giphy URL." };
    }

    // Snapshot the quoted message so deletions/edits don't break old replies.
    let replyToAuthorName: string | undefined;
    let replyToContent: string | undefined;
    let replyToType: string | undefined;
    if (args.replyToId) {
      const original = await ctx.db.get(args.replyToId);
      if (original) {
        replyToAuthorName = original.authorName;
        replyToContent = original.content;
        replyToType = original.type;
      }
    }

    const postId = await ctx.db.insert("feed", {
      authorId: author._id,
      authorName: author.name,
      authorAvatar: author.avatar,
      type: args.type,
      content: args.content,
      gameId: args.gameId,
      gameName: args.gameName,
      gameEmoji: args.gameEmoji,
      stage: args.stage,
      stars: args.stars,
      createdAt: Date.now(),
      replyToId: args.replyToId,
      replyToAuthorName,
      replyToContent,
      replyToType,
    });
    return { postId };
  },
});

/**
 * Share a pass & play result ("Mia beat Dad at Chess") to the activity feed.
 * Opt-in from the result screen; no score or stars are recorded, since one
 * device playing both sides can't be trusted for the leaderboard.
 *
 * The sentence is written here from seat names + winner — never taken as
 * free text — so kid mode stays activity-only.
 */
export const postLocalMatch = mutation({
  args: {
    sessionToken: v.string(),
    gameId: v.string(),
    seatNames: v.array(v.string()),
    winnerSeat: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const author = await playerFromSession(ctx, args.sessionToken);
    if (!author) return { error: "Not signed in." };
    const gameName = PASS_AND_PLAY_GAMES[args.gameId];
    if (!gameName) return { error: "Unknown game." };
    if (args.seatNames.length < 2 || args.seatNames.length > 4) return { error: "Pick 2–4 players." };
    if (!args.seatNames.every(isValidSeatName)) return { error: "Player names must be 1–20 letters." };
    const names = args.seatNames.map(n => n.trim());
    const w = args.winnerSeat;
    if (w !== undefined && (!Number.isInteger(w) || w < 0 || w > names.length)) return { error: "Invalid result." };
    if (author.kidMode) {
      // Guests are free-typed names; kids can only name real family members.
      const family = new Set((await ctx.db.query("players").collect())
        .filter(p => p.status === undefined || p.status === "approved")
        .map(p => p.name.toLowerCase()));
      if (!names.every(n => family.has(n.toLowerCase()))) {
        return { error: "Kid mode can only share games between family members." };
      }
    }
    const summary = describeMatchNames(names, w, gameName);
    const postId = await ctx.db.insert("feed", {
      authorId: author._id,
      authorName: author.name,
      authorAvatar: author.avatar,
      type: "score",
      content: `🏠 ${summary} (pass & play)`,
      gameId: args.gameId,
      createdAt: Date.now(),
    });
    return { postId };
  },
});

export const getFeed = query({
  args: { limit: v.optional(v.number()), sessionToken: v.string() },
  handler: async (ctx, args) => {
    const viewer = await playerFromSession(ctx, args.sessionToken);
    if (!viewer) return [];
    const limit = Math.min(args.limit ?? 50, 100);
    // Walk newest-first until the page is full of rows this viewer may see.
    // Filtering after a single take() would let old chat crowd out scores.
    const visible: Doc<"feed">[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 8 && visible.length < limit; page++) {
      const result = await ctx.db
        .query("feed")
        .withIndex("by_time")
        .order("desc")
        .paginate({ numItems: 50, cursor });
      for (const post of result.page) {
        if (!visibleToViewer(post, viewer.createdAt)) continue;
        visible.push(post);
        if (visible.length >= limit) break;
      }
      if (result.isDone) break;
      cursor = result.continueCursor;
    }
    return visible.map(p => ({ id: p._id, authorName: p.authorName, authorAvatar: p.authorAvatar, type: p.type, content: p.content, gameId: p.gameId, gameName: p.gameName, gameEmoji: p.gameEmoji, stage: p.stage, stars: p.stars, createdAt: p.createdAt }));
  },
});

const mapPost = (p: any) => ({
  id: p._id,
  authorId: p.authorId,
  authorName: p.authorName,
  authorAvatar: p.authorAvatar,
  type: p.type,
  content: p.content,
  gameId: p.gameId,
  gameName: p.gameName,
  gameEmoji: p.gameEmoji,
  stage: p.stage,
  stars: p.stars,
  createdAt: p.createdAt,
  replyToId: p.replyToId,
  replyToAuthorName: p.replyToAuthorName,
  replyToContent: p.replyToContent,
  replyToType: p.replyToType,
});

const CHAT_POST_TYPES = ["chat", "gif", "gif_url", "sticker"] as const;

export const getChatMessages = query({
  args: { limit: v.optional(v.number()), sessionToken: v.string() },
  handler: async (ctx, args) => {
    const limit = Math.min(Math.max(1, args.limit ?? 100), 100);
    const viewer = await playerFromSession(ctx, args.sessionToken);
    if (!viewer || viewer.kidMode) return [];
    // Hide chat history that predates the viewer's join time.
    const since = viewer.createdAt;
    // Fetch each chat-style type up to `limit` so heavy GIF threads don't drop older GIFs.
    const buckets = await Promise.all(
      CHAT_POST_TYPES.map(type =>
        ctx.db.query("feed").withIndex("by_type_time", q => q.eq("type", type)).order("desc").take(limit),
      ),
    );
    // Merge, drop anything older than the viewer joined, sort desc, cap to limit
    const visible = buckets
      .flat()
      .filter(p => p.createdAt >= since)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);

    // Bundle reactions for the visible posts. Done in one parallel batch so
    // the client gets reactions in the same snapshot as the messages.
    const reactionsPerPost = await Promise.all(
      visible.map(p =>
        ctx.db.query("reactions").withIndex("by_post", q => q.eq("postId", p._id)).collect(),
      ),
    );

    return visible.map((p, i) => ({
      ...mapPost(p),
      reactions: reactionsPerPost[i].map(r => ({
        id: r._id,
        playerId: r.playerId,
        playerName: r.playerName,
        emoji: r.emoji,
      })),
    }));
  },
});

// Newest chat-style post timestamp — powers the unread dot in the nav
// without subscribing the whole message list.
export const getLatestChatTime = query({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const viewer = args.sessionToken ? await playerFromSession(ctx, args.sessionToken) : null;
    if (args.sessionToken && (!viewer || viewer.kidMode)) return 0;
    const since = viewer?.createdAt ?? 0;

    let latest = 0;
    for (const type of CHAT_POST_TYPES) {
      const recent = await ctx.db
        .query("feed")
        .withIndex("by_type_time", q => q.eq("type", type))
        .order("desc")
        .take(20);
      const match = recent.find(p =>
        p.createdAt >= since && (!viewer || p.authorId !== viewer._id),
      );
      if (match && match.createdAt > latest) latest = match.createdAt;
    }
    return latest;
  },
});

export const getActivity = query({
  args: { limit: v.optional(v.number()), sessionToken: v.string() },
  handler: async (ctx, args) => {
    const viewer = await playerFromSession(ctx, args.sessionToken);
    if (!viewer) return [];
    const limit = Math.min(args.limit ?? 50, 100);
    const posts = await ctx.db.query("feed").withIndex("by_type_time", q => q.eq("type", "score")).order("desc").take(limit);
    return posts.map(mapPost);
  },
});

// Toggle a reaction: if the same (post, player, emoji) row exists, remove it;
// otherwise insert it. A player can stack multiple distinct emojis on the
// same post (Slack/Discord-style), but tapping the same emoji twice
// removes their reaction.
export const toggleReaction = mutation({
  args: {
    sessionToken: v.string(),
    postId: v.id("feed"),
    emoji: v.string(),
  },
  handler: async (ctx, args) => {
    const player = await playerFromSession(ctx, args.sessionToken);
    if (!player) return { error: "Not signed in." };
    if (player.kidMode) return { error: "Chat is switched off in kid mode." };
    const emoji = args.emoji.trim();
    if (!emoji || emoji.length > 16) return { error: "Invalid reaction." };

    const post = await ctx.db.get(args.postId);
    if (!post) return { error: "Message not found." };

    const existing = await ctx.db
      .query("reactions")
      .withIndex("by_post_player", q => q.eq("postId", args.postId).eq("playerId", player._id))
      .collect();
    const match = existing.find(r => r.emoji === emoji);
    if (match) {
      await ctx.db.delete(match._id);
      return { removed: true };
    }
    await ctx.db.insert("reactions", {
      postId: args.postId,
      playerId: player._id,
      playerName: player.name,
      emoji,
      createdAt: Date.now(),
    });
    return { added: true };
  },
});

export const deletePost = mutation({
  args: {
    sessionToken: v.string(),
    postId: v.id("feed"),
  },
  handler: async (ctx, args) => {
    const player = await playerFromSession(ctx, args.sessionToken);
    if (!player) return { error: "Not signed in." };
    const post = await ctx.db.get(args.postId);
    if (!post) return { error: "Message not found." };
    if (post.authorId !== player._id) return { error: "You can only delete your own messages." };
    if (!(CHAT_POST_TYPES as readonly string[]).includes(post.type)) {
      return { error: "Only chat messages can be deleted." };
    }
    const reactions = await ctx.db
      .query("reactions")
      .withIndex("by_post", q => q.eq("postId", args.postId))
      .collect();
    for (const r of reactions) {
      await ctx.db.delete(r._id);
    }
    await ctx.db.delete(args.postId);
    return { deleted: true };
  },
});
