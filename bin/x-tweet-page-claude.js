/* Claude in Chrome の javascript_tool で実行する: X 検索結果の 1 ページ目だけを読んで sessionStorage に貯める (遡る方式)。
   タブが非表示 (最小化・他アプリの裏・裏タブ) でも動く。X は非表示でも最初の 6〜10 件は読み込むが、
   スクロールでの続きは表示中でないと来ないため、スクロールはせず until_time をずらして開き直す。
   使い方:
     1. 「最新」タブで #Vizトーク since_time:<開始> until_time:<終了> を開く
     2. 先頭に const KEY = "148_2026-10-01"; を付けてこのスクリプトを実行する (回数_開催日)
     3. 戻り値の next_until を次の until_time にして 1 に戻る。done が true になったら終わり
        (stuck が true なら同じ 1 秒に投稿が集中して遡れていない → 止めて報告)
     4. x-tweet-download-claude.js でダウンロード → merge_tweets.py
     5. 取り込みを確認したら sessionStorage.removeItem("__vt_collect") と removeItem("__vt_oldest_" + KEY)
   前回の "__vt_oldest_<KEY>" が残っていると 1 ページ目で done になるので、始める前にも消しておく。
   項目は x-tweet-collector-claude.js と同じ。結果は sessionStorage "__vt_collect" に ID で和集合として貯まる。
   戻り値に URL のクエリ文字列を含めないこと (javascript_tool が BLOCKED にする)。 */
await (async () => {
    await new Promise(r => setTimeout(r, 6000));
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
    const store = JSON.parse(sessionStorage.getItem("__vt_collect") || "{}");
    store[KEY] = store[KEY] || {};
    const S = store[KEY];
    const before = Object.keys(S).length;
    const prevOldest = Number(sessionStorage.getItem("__vt_oldest_" + KEY) || Infinity);
    const arts = document.querySelectorAll("article");
    let onPage = 0, oldest = null, newest = null;
    for (const art of arts) {
        const t = parseTweet(art);
        if (!t) continue;
        onPage++;
        S[t.id] = t;
        if (!oldest || t.posted_at < oldest) oldest = t.posted_at;
        if (!newest || t.posted_at > newest) newest = t.posted_at;
    }
    sessionStorage.setItem("__vt_collect", JSON.stringify(store));
    const oldestUnix = oldest ? Math.floor(Date.parse(oldest) / 1000) : null;
    // 前のページより古い投稿が無ければ開始まで届いた (同じ 1 秒に 1 ページ分を超える投稿があった場合も止まる → stuck)
    const done = oldestUnix === null || oldestUnix >= prevOldest;
    if (!done) sessionStorage.setItem("__vt_oldest_" + KEY, String(oldestUnix));
    const jst = s => s ? new Date(s).toLocaleString("sv", { timeZone: "Asia/Tokyo" }) : null;
    return JSON.stringify({
        key: KEY, articles: arts.length, on_page: onPage, added: Object.keys(S).length - before, total: Object.keys(S).length,
        oldest_jst: jst(oldest), newest_jst: jst(newest),
        next_until: done ? null : oldestUnix + 1,
        done, stuck: done && onPage >= 5,
        visibility: document.visibilityState,
    });
})();
