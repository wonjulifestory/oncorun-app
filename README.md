# 온코런 2026 앱 (OncoRun) — 모노레포

제2회 온코런(2026-11-07 토, 연세대 신촌캠퍼스) 참가자용 운동 강도 앱입니다.
**PWA 전용입니다.** 아이폰(Safari)과 안드로이드(크롬) 모두 https://oncorun.pages.dev 를 홈 화면에 추가해 씁니다.

> **플레이스토어 출시 취소 (2026-10-23, 사용자 결정):** “PWA로 할 거야. 구글에 올리지 않을 거야.”
> `android/` Capacitor 프로젝트는 참고용으로 저장소에만 남겨 둡니다. 1.0.6 이후 APK/AAB는 만들지 않으며 플레이 콘솔에 올리지 않습니다.
> 앱 안에는 플레이스토어 링크·배지·QR이 없고, 안드로이드 브라우저에는 크롬 ‘홈 화면에 추가’ 안내가 나옵니다.

```
pwa/        PWA 원본 (정적 HTML/CSS/JS, 빌드 단계 없음) — 자세한 설명: pwa/README.md
  index.html app.js map.js intensity.js courses.js style.css sw.js manifest.json privacy.html
  img/       공식 코스 지도(걷기·뛰기, 앱에 포함)
  icons/     앱 아이콘 (tools/make_icons.py 로 생성)
  ref/       공식 코스 원본 그림·OSM 보행로 데이터 (배포 안 함)
  tools/     코스 추적·지오레퍼런스·아이콘 생성 스크립트 (배포 안 함)
  tests/     e2e 테스트 (playwright-core + Chrome)
  screenshots/  테스트가 만든 화면 캡처
android/    안드로이드 Capacitor 프로젝트 (플레이 출시 취소 — 참고용 보관, 빌드 안 함)
  package.json, package-lock.json, capacitor.config.json
  adapter/   네이티브 어댑터(GPS·화면 켜짐·블루투스 심박을 웹 API 모양으로 연결)
  assets/    @capacitor/assets 원본(아이콘·스플래시, tools/make_assets.py 로 생성)
  tools/     sync_web.sh(pwa → www 복사 + cap sync), build_android.sh, make_assets.py
  tests/     native-sim.cjs (Capacitor 모의 브리지로 앱 동작 확인)
  android/   Gradle 프로젝트 소스
tools/sync_to_repo.sh   작업 폴더(/workspace/…) → 이 저장소로 다시 복사
```

## 화면 잠금
- 아이폰·안드로이드 웹(현재 유일한 배포 형태): 화면이 꺼지면 브라우저가 GPS를 멈추므로 ‘잠금 모드’(시간은 계속, 짐작 위치를 흐리게 표시, 결승선에서 ‘🏁 완주’ → 공식 거리 ÷ 시간) + 선택 ‘절전 화면’.
- (보관용) 안드로이드 앱: `android/android/app/src/main/java/com/oncorun/pace/TrackerService.java`(위치 포그라운드 서비스, 메모리 버퍼) + `TrackerPlugin.java`(JS 연결) → `android/adapter/native-adapter.src.js`가 `navigator.geolocation.watchPosition`처럼 전달하고, 잠금 해제 시 놓친 위치를 순서대로 다시 넣어 줍니다.
- (취소됨) 플레이 콘솔 입력 내용: `android/PLAY_CONSOLE_GUIDE.md`

## 테스트
```bash
# PWA e2e (Chrome 필요: /usr/bin/google-chrome, playwright-core: /tmp/pw)
cd pwa && python3 -m http.server 8473 --bind 127.0.0.1 &
node tests/e2e.cjs http://127.0.0.1:8473/

# 안드로이드 어댑터 모의 테스트 (먼저 sync 해서 android/www 생성)
cd android && npm ci && bash tools/sync_web.sh && node tests/native-sim.cjs
```

## 안드로이드 동기화·빌드 (보관용 — 플레이 출시 취소로 지금은 빌드하지 않음)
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
흰 글자 ‘온코런’(Gothic A1 Black) + 연세 블루 #00215D (PANTONE 281C) 배경. 앱 UI 테마도 연세 블루 계열(#00215D 헤더 · #0F4C9C 버튼/강조 · #E8EEF8 선택 배경 · #F3F6FB 바탕)입니다. 운동 강도 색(가볍게 파랑 · 중강도 초록 · 고강도 주황)은 의미 색이라 그대로입니다.
글꼴 Gothic A1은 SIL Open Font License 1.1 글꼴로, 아이콘 생성용으로 `tools/fonts/`에 들어 있습니다.

## 저장소 갱신
```bash
bash tools/sync_to_repo.sh --check   # 복사 + 비밀 정보 검사
git add -A && git commit -m "…" && git push
```

배포(PWA 호스팅)와 플레이스토어 업로드는 이 저장소에서 자동으로 하지 않습니다.
