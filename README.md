# DraftMerge

두 원고를 문단·문장·단어·줄 단위로 비교하고, 변경 블록마다 사용할 표현을 선택해
최종 원고를 만드는 Vue 기반 웹 앱입니다. 완성된 글은 TXT, Markdown, LaTeX로
내보낼 수 있습니다.

## 주요 기능

- 원고 A/B 직접 입력 및 TXT, Markdown, TEX 파일 불러오기
- 문단, 문장, 단어, 줄 단위 비교
- 변경 블록별 `A 사용`, `B 사용`, `둘 다`, `직접 수정`
- 좌우 비교와 통합 비교 보기
- 최종 병합본 자유 편집 및 브라우저 자동 저장
- TXT, Markdown, LaTeX 다운로드
- 한국어 XeLaTeX용 `kotex` 문서 생성
- 반응형 모바일 화면

모든 비교와 변환은 브라우저 안에서 처리되며 원고를 외부 서버로 전송하지 않습니다.

## 로컬 실행

```bash
npm install
npm run dev
```

프로덕션 빌드는 `npm run build`로 생성됩니다.

## GitHub Pages 배포

`.github/workflows/deploy.yml`이 포함되어 있습니다.

1. 프로젝트를 GitHub 저장소의 `main` 브랜치에 올립니다.
2. 저장소의 **Settings → Pages → Build and deployment**에서 Source를
   **GitHub Actions**로 선택합니다.
3. 이후 `main`에 푸시하면 자동으로 빌드하고 배포합니다.
