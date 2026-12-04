# LimitPack

사진을 서류별 PDF로 만들고 파일마다 다른 제출 용량 제한을 확인하는 오프라인 Android 앱입니다. 사진을 고르고 페이지를 편집한 뒤 파일 이름과 상한을 지정합니다. 실제 PDF 크기와 미리보기를 확인하고 개별 PDF를 공유하거나 선택한 폴더에 묶음으로 저장할 수 있습니다.

## 개발

Node 24와 pnpm 11을 사용합니다.

```sh
pnpm install --frozen-lockfile
pnpm run check
pnpm run prepare:android
pnpm run check:release
```

React Native 웹 개발 빌드는 `pnpm --filter @seorilabs/mobile exec expo export --platform web --output-dir <폴더>`로 만듭니다. `scripts/qa_limitpack.py`에 그 폴더와 빈 결과 경로를 전달하면 합성 사진과 실제 PDF를 사용해 흐름을 검수합니다. 해당 스크립트는 Python, Pillow, Playwright Chromium과 Poppler의 `pdfinfo`를 씁니다.

[승인 설계](docs/design/2026-12-04-limitpack-v1/design.md) · [Google Play 등록 정본](play-store/google-play.config.json)
