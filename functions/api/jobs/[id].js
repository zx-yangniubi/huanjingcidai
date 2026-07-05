export function onRequestGet() {
  return json({
    status: "error",
    error: "Cloudflare Pages 版本使用直接生成模式，不使用后台任务队列。请重新点击生成。"
  });
}

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });
}

