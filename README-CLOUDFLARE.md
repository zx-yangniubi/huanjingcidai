# huanjingcidai Cloudflare Pages deployment

This is a clean Cloudflare-ready repository for 幻境词袋.

## Cloudflare Pages settings

- Project name: `huanjingcidai`
- Framework preset: `None`
- Build command: leave empty, or use `npm run build`
- Build output directory: `/`
- Root directory: leave empty if this folder is the repository root

## Notes

- API keys are not bundled.
- GPT Image 2.0 and AI assistant settings are saved in browser cookies after the user fills them online.
- `tools/cloudflared.exe` is not included because Cloudflare Pages has a 25 MiB per-file limit.
- Original image assets are kept without compression or ratio changes.

