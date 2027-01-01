(async () => {
    const SCROLL_INTERVAL_MS = 2500;
    const SCROLL_MAX_TRIES = 200;
    const NO_GROWTH_STOP = 6;

    let hint = "";
    try {
        const u = new URL(window.location.href);
        const q = u.searchParams.get("q") || "";
        const sinceMatch = q.match(/since:(\d{4}-\d{2}-\d{2})/);
        if (sinceMatch) hint = "," + sinceMatch[1];
    } catch (e) {}

    const EPISODE_HINT = prompt("回数,開催日を入力 (例: 102,2025-05-01)", hint);
    if (!EPISODE_HINT) return;
    const [epStr, dateStr] = EPISODE_HINT.split(",").map(s => s.trim());
    const episode = parseInt(epStr, 10);
    if (!episode || !dateStr) { alert("入力が不正です"); return; }

    const seen = new Set();
    const tweets = [];

    /* 1 件の投稿を読む。X の画面構造は 2 種類あり、切り替わることがあるので両方に対応する:
         A: data-testid あり (引用は div[role="link"] の中)。2027-01-01 時点はこちら
         B: data-testid なし、id が "-time" "-text" 等で終わる (引用は入れ子の article)。2026-12 下旬に出た
       引用された投稿は null。posted_at は投稿 ID に含まれる作成時刻から求める。 */
    const parseTweet = art => {
        if (art.parentElement.closest("article")) return null;
        const quoted = e => e.closest("article") !== art || art.contains(e.parentElement.closest('div[role="link"]'));
        const own = sel => [...art.querySelectorAll(sel)].find(e => !quoted(e));
        const link = own('a[id$="-time"]') || [...art.querySelectorAll('a[href*="/status/"]')]
            .find(e => !quoted(e) && /^\/[^/]+\/status\/\d+$/.test(e.getAttribute("href")));
        const m = link?.getAttribute("href").match(/^\/([^/]+)\/status\/(\d+)/);
        if (!m) return null;
        const count = (...names) => {
            const sel = names.map(n => '[data-testid="' + n + '"], [data-engagement-action="' + n + '"] button').join(", ");
            const label = own(sel)?.getAttribute("aria-label") || "";
            return parseInt(label.replace(/,/g, "").match(/\d+/)?.[0] || "0", 10);
        };
        const sec = Math.floor((Number(BigInt(m[2]) >> 22n) + 1288834974657) / 1000);
        const replyTo = own('[data-testid="reply-to-status-name-container"] a, [id$="-reply"] a[href^="/"]')?.getAttribute("href").slice(1) || null;
        return {
            id: m[2],
            url: "https://x.com/" + m[1] + "/status/" + m[2],
            author_name: own('[data-testid="User-Name"] a span, [id$="-author"] [dir="auto"]')?.textContent.trim() || m[1],
            author_handle: m[1],
            posted_at: new Date(sec * 1000).toISOString(),
            text: (own('[data-testid="tweetText"], [id$="-text"]')?.innerText || "").trim(),
            is_reply: !!replyTo,
            reply_to_handle: replyTo,
            has_media: !!art.querySelector('[data-testid="tweetPhoto"], [data-testid="videoPlayer"], [data-engagement-action="media"], video'),
            metrics: { replies: count("reply"), reposts: count("retweet", "unretweet"), likes: count("like", "unlike") },
        };
    };

    function extractVisible() {
        for (const art of document.querySelectorAll("article")) {
            const t = parseTweet(art);
            if (!t || seen.has(t.id)) continue;
            seen.add(t.id);
            tweets.push(t);
        }
    }

    let lastCount = 0;
    let noGrowthCount = 0;
    for (let i = 0; i < SCROLL_MAX_TRIES; i++) {
        extractVisible();
        window.scrollBy(0, window.innerHeight * 0.9);
        await new Promise(r => setTimeout(r, SCROLL_INTERVAL_MS));
        if (tweets.length === lastCount) {
            noGrowthCount++;
            if (noGrowthCount >= NO_GROWTH_STOP) break;
        } else {
            noGrowthCount = 0;
        }
        lastCount = tweets.length;
    }
    extractVisible();

    tweets.sort((a, b) => (a.posted_at || "").localeCompare(b.posted_at || ""));

    const out = {
        episode, date: dateStr,
        collected_at: new Date().toISOString(),
        audio_start_time_jst: null,
        audio_start_note: "null の場合は最初のツイート -5分 を仮の音源開始時刻として扱う。",
        tweet_count: tweets.length,
        tweets,
    };

    const json = JSON.stringify(out, null, 2);
    const filename = episode + "_" + dateStr + ".json";

    const blob = new Blob([json], { type: "application/json" });
    const bloburl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = bloburl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(bloburl), 1000);

    try {
        await navigator.clipboard.writeText(json);
        alert("✅ " + tweets.length + "件のtweetを抽出。\n" + filename + " をダウンロード＋クリップボードにコピーしました。\n~/Downloads から tweets/ にmvしてください。");
    } catch (e) {
        alert("✅ " + tweets.length + "件のtweetを抽出。\n" + filename + " をダウンロードしました。");
    }
    console.log(out);
})();
