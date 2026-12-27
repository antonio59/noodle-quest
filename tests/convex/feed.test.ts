// @vitest-environment edge-runtime
import { describe, expect, test } from "vitest";
import { api } from "../../convex/_generated/api";
import { setup, approvedPlayer as signedUp } from "./setup";

describe("createPost kid mode", () => {
  test("kid-mode players can't post chat or GIFs", async () => {
    const t = setup();
    const kid = await signedUp(t, "Kid");
    await t.run(async ctx => ctx.db.patch(kid.playerId, { kidMode: true }));
    for (const [type, content] of [
      ["chat", "hi"],
      ["gif_url", "https://media0.giphy.com/media/x/200w.gif"],
      ["sticker", "happy"],
    ] as const) {
      const res = await t.mutation(api.feed.createPost, { sessionToken: kid.sessionToken, type, content });
      expect(res.error).toBe("Chat is switched off in kid mode.");
    }
    const feed = await t.run(async ctx => ctx.db.query("feed").collect());
    expect(feed).toHaveLength(0);
  });

  test("everyone else can still chat", async () => {
    const t = setup();
    const alice = await signedUp(t, "Alice");
    const res = await t.mutation(api.feed.createPost, { sessionToken: alice.sessionToken, type: "chat", content: "hi" });
    expect(res.postId).toBeDefined();
  });

  test("kid-mode players cannot read chat, react, or see unread chat timestamps", async () => {
    const t = setup();
    const alice = await signedUp(t, "Alice");
    const kid = await signedUp(t, "Kid");
    const { postId } = await t.mutation(api.feed.createPost, { sessionToken: alice.sessionToken, type: "chat", content: "hello" });
    await t.run(async ctx => ctx.db.patch(kid.playerId, { kidMode: true }));

    expect(await t.query(api.feed.getChatMessages, { sessionToken: kid.sessionToken })).toEqual([]);
    expect(await t.query(api.feed.getLatestChatTime, { sessionToken: kid.sessionToken })).toBe(0);
    const react = await t.mutation(api.feed.toggleReaction, { sessionToken: kid.sessionToken, postId: postId!, emoji: "🔥" });
    expect(react.error).toBe("Chat is switched off in kid mode.");
  });
});

describe("chat deletePost, reaction validation, and unread timestamp", () => {
  test("author can delete their own chat message (and reactions), others cannot", async () => {
    const t = setup();
    const alice = await signedUp(t, "Alice");
    const bob = await signedUp(t, "Bob");
    const { postId } = await t.mutation(api.feed.createPost, { sessionToken: alice.sessionToken, type: "chat", content: "oops" });
    await t.mutation(api.feed.toggleReaction, { sessionToken: bob.sessionToken, postId: postId!, emoji: "😂" });

    const forbidden = await t.mutation(api.feed.deletePost, { sessionToken: bob.sessionToken, postId: postId! });
    expect(forbidden.error).toBe("You can only delete your own messages.");

    const ok = await t.mutation(api.feed.deletePost, { sessionToken: alice.sessionToken, postId: postId! });
    expect(ok.deleted).toBe(true);
    expect(await t.run(async ctx => ctx.db.get(postId!))).toBeNull();
    expect(await t.run(async ctx => ctx.db.query("reactions").collect())).toHaveLength(0);
  });

  test("toggleReaction rejects empty or oversized emoji values", async () => {
    const t = setup();
    const alice = await signedUp(t, "Alice");
    const { postId } = await t.mutation(api.feed.createPost, { sessionToken: alice.sessionToken, type: "chat", content: "hi" });
    expect((await t.mutation(api.feed.toggleReaction, { sessionToken: alice.sessionToken, postId: postId!, emoji: "   " })).error).toBe("Invalid reaction.");
    expect((await t.mutation(api.feed.toggleReaction, { sessionToken: alice.sessionToken, postId: postId!, emoji: "x".repeat(20) })).error).toBe("Invalid reaction.");
  });

  test("getLatestChatTime ignores messages sent before viewer joined and viewer's own messages", async () => {
    const t = setup();
    const alice = await signedUp(t, "Alice");
    await t.mutation(api.feed.createPost, { sessionToken: alice.sessionToken, type: "chat", content: "before bob" });
    // Alice's own message shouldn't mark unread for Alice
    expect(await t.query(api.feed.getLatestChatTime, { sessionToken: alice.sessionToken })).toBe(0);

    // Bob joins strictly after Alice's post
    const bob = await signedUp(t, "Bob");
    await t.run(async ctx => ctx.db.patch(bob.playerId, { createdAt: Date.now() + 5000 }));
    expect(await t.query(api.feed.getLatestChatTime, { sessionToken: bob.sessionToken })).toBe(0);
  });
});

describe("getFeed history", () => {
  test("drops chat, gif, and sticker rows from before the viewer joined", async () => {
    const t = setup();
    const elder = await signedUp(t, "Elder");
    await t.mutation(api.feed.createPost, { sessionToken: elder.sessionToken, type: "chat", content: "old secret" });
    await t.mutation(api.feed.createPost, {
      sessionToken: elder.sessionToken,
      type: "gif_url",
      content: "https://media0.giphy.com/media/x/200w.gif",
    });
    await t.mutation(api.feed.createPost, { sessionToken: elder.sessionToken, type: "sticker", content: "happy" });
    await t.mutation(api.games.saveScore, {
      sessionToken: elder.sessionToken, gameId: "chess", stage: 1, score: 40, stars: 1,
    });
    await t.run(async ctx => {
      const posts = await ctx.db.query("feed").collect();
      for (const post of posts) await ctx.db.patch(post._id, { createdAt: 1 });
      await ctx.db.insert("feed", {
        authorId: elder.playerId,
        authorName: "Elder",
        authorAvatar: "🦊",
        type: "gif",
        content: "legacy-gif",
        createdAt: 1,
      });
    });

    const newbie = await signedUp(t, "Newbie");
    await t.mutation(api.feed.createPost, { sessionToken: newbie.sessionToken, type: "chat", content: "hello now" });
    const feed = await t.query(api.feed.getFeed, { sessionToken: newbie.sessionToken });
    const contents = feed.map(p => p.content);
    expect(contents).toContain("hello now");
    expect(contents).toContain("⭐ on chess!");
    expect(contents).not.toContain("old secret");
    expect(contents).not.toContain("https://media0.giphy.com/media/x/200w.gif");
    expect(contents).not.toContain("happy");
    expect(contents).not.toContain("legacy-gif");
  });

  test("old chat does not crowd scores out of the page", async () => {
    const t = setup();
    const elder = await signedUp(t, "Elder");
    await t.mutation(api.games.saveScore, {
      sessionToken: elder.sessionToken, gameId: "chess", stage: 1, score: 40, stars: 1,
    });
    for (let i = 0; i < 55; i++) {
      await t.mutation(api.feed.createPost, {
        sessionToken: elder.sessionToken, type: "chat", content: `secret ${i}`,
      });
    }
    await t.run(async ctx => {
      const posts = await ctx.db.query("feed").collect();
      for (const post of posts) {
        await ctx.db.patch(post._id, { createdAt: post.type === "score" ? 1 : 2 });
      }
    });
    const newbie = await signedUp(t, "Newbie");
    const feed = await t.query(api.feed.getFeed, { sessionToken: newbie.sessionToken, limit: 50 });
    expect(feed.map(p => p.content)).toContain("⭐ on chess!");
    expect(feed.some(p => p.type === "chat")).toBe(false);
  });
});

describe("postLocalMatch", () => {
  const share = (t: ReturnType<typeof setup>, sessionToken: string, over: Partial<{ gameId: string; seatNames: string[]; winnerSeat: number }> = {}) =>
    t.mutation(api.feed.postLocalMatch, { sessionToken, gameId: "chess", seatNames: ["Dad", "Mia"], winnerSeat: 2, ...over });

  test("posts a server-written pass & play result to the activity feed", async () => {
    const t = setup();
    const dad = await signedUp(t, "Dad");
    const res = await share(t, dad.sessionToken);
    expect(res.postId).toBeDefined();
    const activity = await t.query(api.feed.getActivity, { sessionToken: dad.sessionToken });
    expect(activity).toHaveLength(1);
    expect(activity[0].content).toBe("🏠 Mia beat Dad at Chess (pass & play)");
    expect(activity[0].gameId).toBe("chess");
  });

  test("writes draws and 3+ player wins too", async () => {
    const t = setup();
    const dad = await signedUp(t, "Dad");
    await share(t, dad.sessionToken, { gameId: "uno", winnerSeat: 0 });
    await share(t, dad.sessionToken, { gameId: "snakes-ladders", seatNames: ["Dad", "Mia", "Leo"], winnerSeat: 3 });
    const contents = (await t.query(api.feed.getActivity, { sessionToken: dad.sessionToken })).map(p => p.content);
    expect(contents).toContain("🏠 Dad and Mia drew at UNO (pass & play)");
    expect(contents).toContain("🏠 Leo won Snakes & Ladders against Dad and Mia (pass & play)");
  });

  test("rejects games without pass & play, bad seats and bad winners", async () => {
    const t = setup();
    const dad = await signedUp(t, "Dad");
    expect((await share(t, "bogus")).error).toBe("Not signed in.");
    expect((await share(t, dad.sessionToken, { gameId: "sudoku" })).error).toBe("Unknown game.");
    expect((await share(t, dad.sessionToken, { seatNames: ["Dad"] })).error).toBe("Pick 2–4 players.");
    expect((await share(t, dad.sessionToken, { seatNames: ["Dad", "x".repeat(21)] })).error).toBe("Player names must be 1–20 letters.");
    expect((await share(t, dad.sessionToken, { seatNames: ["Dad", "<b>hi</b>"] })).error).toBe("Player names must be 1–20 letters.");
    expect((await share(t, dad.sessionToken, { winnerSeat: 3 })).error).toBe("Invalid result.");
  });

  test("kid mode can share, but only games between family members", async () => {
    const t = setup();
    const kid = await signedUp(t, "Mia");
    await signedUp(t, "Dad");
    await t.run(async ctx => ctx.db.patch(kid.playerId, { kidMode: true }));
    expect((await share(t, kid.sessionToken, { seatNames: ["mia", "Dad"] })).postId).toBeDefined();
    const guest = await share(t, kid.sessionToken, { seatNames: ["Mia", "Poo head"] });
    expect(guest.error).toBe("Kid mode can only share games between family members.");
  });
});
