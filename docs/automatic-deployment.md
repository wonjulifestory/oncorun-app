# Cloudflare Pages 자동 배포

- 운영 주소: https://oncorun.pages.dev
- GitHub 저장소: https://github.com/wonjulifestory/oncorun-app
- 배포 트리거: `codex/oncorun-v3.11` 브랜치에 push
- Cloudflare 프로젝트: `oncorun`, 운영 배포 브랜치 인수: `main`
- 워크플로: `.github/workflows/cloudflare-pages.yml`

GitHub의 기존 `main`은 과거 앱 구조이므로 자동 배포 대상으로 쓰지 않는다.
로컬 `main`의 upstream은 `origin/codex/oncorun-v3.11`이다. 이름이 달라
기본 Git 설정에서 인수 없는 push가 실패할 수 있으므로 다음 명령을 쓴다.

```powershell
git push origin HEAD:codex/oncorun-v3.11
```

## 최초 연결

GitHub 저장소 Settings → Secrets and variables → Actions에 다음 repository secrets가 필요하다.

- `CLOUDFLARE_ACCOUNT_ID`: 기존 `oncorun` 프로젝트의 계정 ID
- `CLOUDFLARE_API_TOKEN`: 해당 계정의 Cloudflare Pages Edit 권한만 가진 API 토큰

개인 Wrangler OAuth 토큰은 만료되므로 CI 시크릿으로 복사하지 않는다.
공식 절차: https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/

2026-10-25 준비 상태: 워크플로와 공개 파일 패키징 검증을 준비했다.
Cloudflare 로그인 및 위 시크릿 등록, 첫 원격 배포 성공 확인이 남아 있다.

## 검증 및 업로드 범위

배포 전에 JavaScript 구문을 검사한다. `node tools/prepare-deploy.cjs`는
실행 HTML/JS/CSS, manifest, 보안 헤더, 아이콘과 이미지로만
`.wrangler/deploy-public`을 만들고 서비스워커의 사전 캐시 파일 누락을 검사한다.
기존 출력 폴더가 있으면 재사용하지 않고 중단한다. 로컬 재검증 전에는
이 출력 폴더만 삭제한다. GitHub runner에서는 매번 새 checkout을 사용한다.

README, docs, tests, tools, Git 정보와 환경설정·인증 파일은 업로드하지 않는다.
배포 완료 후 운영 서버의 config.js 및 QR 이미지를 커밋 파일과 비교한다.
GitHub Actions 실행 결과에서 배포 성공 여부를 확인한다.

앱 동작을 수정할 때의 버전 증가 규칙은 AGENTS.md를 따른다.
자동 배포 설정만 바꾸는 이번 작업은 앱 버전을 변경하지 않는다.
