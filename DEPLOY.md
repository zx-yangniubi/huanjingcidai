# 幻境词袋部署说明

这是一个 Node.js Web 服务，不是纯静态站点。`server.js` 同时负责：

- 静态页面访问
- PromptHub 数据代理
- PromptHub 图片代理
- GPT Image 生成接口代理
- API 设置保存接口

## 推荐上线方式：Render

1. 新建 Render Web Service。
2. 连接代码仓库，或上传本次打包的源码。
3. Build Command 使用：

```bash
npm install --omit=dev
```

4. Start Command 使用：

```bash
npm start
```

5. 在 Render 环境变量里配置：

```bash
IMAGE_API_BASE_URL=https://api.wbx918.online/v1
IMAGE_API_KEY=你的 key
```

6. 健康检查路径：

```bash
/api/status
```

## 注意

- 不要上传 `.env` 和 `api-config.json`，里面可能有真实密钥。
- 页面里的 API 设置弹窗会保存到服务器本地 `api-config.json`。云平台重新部署后可能会恢复为环境变量配置。
- 如果要长期稳定运营，建议把 API 设置改成数据库保存。
