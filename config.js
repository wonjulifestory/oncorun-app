// 수정 배포마다 version을 올립니다. 화면 표시와 서비스워커 캐시가 이 값을 함께 사용합니다.
// 온코런 2026은 PWA(웹앱) 전용이에요. 아이폰·안드로이드 모두 홈 화면에 추가해 써요 (플레이스토어 앱 없음).
globalThis.ONCORUN_CONFIG = {
  version: "3.10",
  // 주최 표기 출처: https://oncorun1885.com/ (2026-10-24 확인)
  organizers: ["연세암병원 암예방센터", "연세대학교 스포츠응용산업학과", "서대문구"],
  organizerLogos: ["img/organizer-yonsei-cancer.png", "img/organizer-yonsei-university.png", "img/organizer-seodaemun.png"]
};
