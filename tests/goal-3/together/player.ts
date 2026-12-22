import { expect, type Page } from "@playwright/test";

// Test-only implementation of the public IFrame API callbacks. No network
// requests are intercepted in production or in the opt-in real-player probe.
export async function fixturePlayer(page: Page, title = "Fixture song") {
  const requests: string[] = [];
  await page.route(
    /^https:\/\/(www\.youtube\.com|i\.ytimg\.com)\//,
    async (r) => {
      const url = new URL(r.request().url());
      requests.push(url.pathname);
      if (url.pathname === "/oembed")
        return r.fulfill({
          headers: { "Access-Control-Allow-Origin": "*" },
          json: { title, author_name: "Test artist - Topic" },
        });
      if (url.pathname.startsWith("/embed/")) {
        const origin = new URL(page.url()).origin;
        expect(r.request().headers().referer).toBe(origin + "/");
        expect(url.searchParams.get("origin")).toBe(origin);
        expect(url.searchParams.get("enablejsapi")).toBe("1");
        return r.fulfill({
          contentType: "text/html",
          body: "<!doctype html><title>API fixture</title>",
        });
      }
      if (url.pathname !== "/iframe_api") return r.fulfill({ status: 204 });
      await r.fulfill({
        contentType: "application/javascript",
        body: `
    window.made=0;window.destroyed=0;
    window.YT={Player:class {
      constructor(node,options){
       window.deck=this;window.made++;
       this.o=options;this.events=options.events;
       this.pos=0;this.code=5;this.frame=node;this.id=new URL(node.src).pathname.split("/").pop();
       setTimeout(()=>window.denied?this.events.onError({data:150}):this.events.onReady({target:this}),20);
      }
      change(state){this.pos=this.getCurrentTime();this.last=performance.now();this.code=state;this.events.onStateChange({target:this,data:state})}
      getVideoData(){return {video_id:this.id,isLive:!!window.live}}
      getCurrentTime(){return this.code===1?this.pos+(performance.now()-this.last)/1000:this.pos}
      getDuration(){return 240}
      getPlayerState(){return this.code}
      playVideo(){if(window.block)return this.events.onAutoplayBlocked();this.change(1)}
      pauseVideo(){this.change(2)}
      seekTo(pos){this.pos=pos;this.last=performance.now()}
      destroy(){window.destroyed++;this.frame.remove();this.code=-1}
    }};
    window.onYouTubeIframeAPIReady();
   `,
      });
    },
  );
  return requests;
}
export async function press(page: Page, name: string) {
  await page
    .getByRole("button", { name, exact: true })
    .last()
    .tap({ timeout: 6500 });
}
export async function share(page: Page, replace = false) {
  await page
    .getByLabel("YouTube Music song link")
    .fill(
      "https://music.youtube.com/watch?v=" +
        (replace ? "abcdefghijk" : "12345678901") +
        "&si=abc_12",
    );
  await press(page, replace ? "Replace for both" : "Share song");
}
export const reading = (p: Page) =>
  p.evaluate(() => (window as any).deck.getCurrentTime() as number);
export async function drift(a: Page, b: Page) {
  const sample = async () => {
    const [x, y] = await Promise.all([reading(a), reading(b)]);
    return Math.abs(x - y);
  };
  await expect.poll(sample, { timeout: 9000 }).toBeLessThan(0.75);
  return sample();
}
