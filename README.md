# 온코런 운동강도 앱 (OncoRun) — 모노레포

## 현재 행사 체험 버전 (2026-10-21)

암 예방을 위한 중강도 운동을 직접 체험하고 자신의 강도 감각을 익히는 앱입니다.
사전 연습/행사 선택 → 빠르게 걷기/달리기 선택 → 말하기 테스트 안내와 측정 →
체험 종료 → 느낌 설문 저장 → 기록 재조회 흐름을 제공합니다.
달력과 주간 150~300분 달성 관리는 추후 확장 범위입니다.

- GPS 강도는 참고 추정치이며 개인의 체감과 별도로 표시합니다.
- GPS가 끊긴 시간은 강도별 시간으로 채우지 않습니다.
- 코스 선택만으로 완주를 인증하거나 공식 거리를 이동한 것으로 계산하지 않습니다.
- 설문은 선택 사항이며 운동 중 반복 입력을 요구하지 않습니다. 기록과 답변은 기기에만 저장됩니다.
- 기존 기록은 보존합니다. 첫 행사 버전의 결과 화면에 주간 달성률을 표시하지 않습니다.

로컬 미리보기: 저장소 루트에서 `python -m http.server 8473 --bind 127.0.0.1 --directory pwa`,
브라우저에서 `http://127.0.0.1:8473/` 접속.
다른 휴대폰에서 접속하려면 별도 HTTPS 호스팅이 필요합니다.

현재 테스트:

```powershell
# Playwright 설치 경로가 NODE_PATH에 있고 Chrome이 설치되어 있어야 합니다.
node pwa/tests/event-experience.cjs
node android/tests/tracker-state.cjs
```

2026-10-21 검증: 브라우저 10개 흐름 및 네이티브 추적 소스 모의 테스트 4개 통과.
320px 모바일 가로 넘침, 오프라인 재실행, GPS 단절/권한 거부, 중복 위치,
일시정지/재개/재로딩, 설문 수정, 기록 삭제, 저장 실패와 비동기 종료 경합을 확인했습니다.
기존 `pwa/tests/e2e.cjs`와 `android/tests/native-sim.cjs`는 이전 UI 기준이므로 최신 행사 화면의 통과 근거로 사용하지 않습니다.

**Android 상태:** 이번 환경에서는 npm 레지스트리 연결이 불가하여 의존성을 설치하지 못했습니다.
`native-adapter.src.js`는 수정했지만 배포용 `native-adapter.js`는 재생성하지 못했습니다.
아래 정상 빌드 절차를 수행하기 전에는 기존 번들/APK를 이번 버전으로 배포하지 마세요.
실제 휴대폰의 잠금 중 GPS, 배터리, BLE 및 현장 코스 정확도는 별도 확인이 필요합니다.

제2회 온코런(2026-11-07 토, 연세대 신촌캠퍼스) 참가자용 운동 강도 앱입니다.
같은 웹 코드를 **아이폰은 PWA**, **안드로이드는 Capacitor 앱(플레이스토어)** 으로 씁니다.

```
pwa/        PWA 원본 (정적 HTML/CSS/JS, 빌드 단계 없음) — 자세한 설명: pwa/README.md
  index.html app.js map.js intensity.js courses.js style.css sw.js manifest.json privacy.html
  img/       공식 코스 지도(걷기·뛰기, 앱에 포함)
  icons/     앱 아이콘 (tools/make_icons.py 로 생성)
  ref/       공식 코스 원본 그림·OSM 보행로 데이터 (배포 안 함)
  tools/     코스 추적·지오레퍼런스·아이콘 생성 스크립트 (배포 안 함)
  tests/     e2e 테스트 (playwright-core + Chrome)
  screenshots/  테스트가 만든 화면 캡처
android/    안드로이드 Capacitor 프로젝트
  package.json, package-lock.json, capacitor.config.json
  adapter/   네이티브 어댑터(GPS·화면 켜짐·블루투스 심박을 웹 API 모양으로 연결)
  assets/    @capacitor/assets 원본(아이콘·스플래시, tools/make_assets.py 로 생성)
  tools/     sync_web.sh(pwa → www 복사 + cap sync), build_android.sh, make_assets.py
  tests/     native-sim.cjs (Capacitor 모의 브리지로 앱 동작 확인)
  android/   Gradle 프로젝트 소스
tools/sync_to_repo.sh   작업 폴더(/workspace/…) → 이 저장소로 다시 복사
```

## 화면 잠금
- 안드로이드 앱: `android/android/app/src/main/java/com/oncorun/pace/TrackerService.java`(위치 포그라운드 서비스, 메모리 버퍼) + `TrackerPlugin.java`(JS 연결) → `android/adapter/native-adapter.src.js`가 `navigator.geolocation.watchPosition`처럼 전달하고, 잠금 해제 시 놓친 위치를 순서대로 다시 넣어 줍니다.
- 아이폰·웹: 화면 잠금으로 GPS가 끊기면 시간만 유지하며 강도 미측정 구간으로 구분합니다. 선택 ‘절전 화면’으로 화면 켜짐 유지를 요청할 수 있습니다.
- 플레이 콘솔 입력 내용: `android/PLAY_CONSOLE_GUIDE.md`

## 테스트
```bash
# PWA e2e (Chrome 필요: /usr/bin/google-chrome, playwright-core: /tmp/pw)
cd pwa && python3 -m http.server 8473 --bind 127.0.0.1 &
node tests/e2e.cjs http://127.0.0.1:8473/

# 안드로이드 어댑터 모의 테스트 (먼저 sync 해서 android/www 생성)
cd android && npm ci && bash tools/sync_web.sh && node tests/native-sim.cjs
```

## 안드로이드 동기화·빌드
```bash
cd android
npm ci
python3 tools/make_assets.py && npx capacitor-assets generate --android \
  --iconBackgroundColor '#00215D' --splashBackgroundColor '#00215D'   # 아이콘을 바꿨을 때만
bash tools/sync_web.sh        # ../pwa → www/ 복사, 어댑터 삽입, npx cap sync android
bash tools/build_android.sh   # debug APK + 서명된 release AAB/APK → dist/
```
- 필요: JDK 21, Android SDK(ANDROID_HOME), Node 22.
- **서명 키는 저장소에 없습니다.** release 빌드에는 `android/keys/keystore.properties`(storeFile, storePassword, keyAlias, keyPassword)와 업로드 키 파일이 따로 필요합니다. 키와 비밀번호는 절대 커밋하지 마세요(.gitignore에 있음).
- 버전: `android/android/gradle.properties`의 `appVersionCode` / `appVersionName` (Play에 올릴 때마다 versionCode 올리기).
- PWA 코드를 바꾸면 `pwa/sw.js`의 `CACHE` 버전을 꼭 올리세요.

## 아이콘
흰 글자 ‘온코런’(Gothic A1 Black) + 연세 블루 #00215D (PANTONE 281C) 배경. 앱 UI 테마 색은 teal(#0d9488) 그대로입니다.
글꼴 Gothic A1은 SIL Open Font License 1.1 글꼴로, 아이콘 생성용으로 `tools/fonts/`에 들어 있습니다.

## 저장소 갱신
```bash
bash tools/sync_to_repo.sh --check   # 복사 + 비밀 정보 검사
git add -A && git commit -m "…" && git push
```

배포(PWA 호스팅)와 플레이스토어 업로드는 이 저장소에서 자동으로 하지 않습니다.
