// 수정 배포마다 version을 올립니다. 화면 표시와 서비스워커 캐시가 이 값을 함께 사용합니다.
// 온코런은 PWA(웹앱) 전용이에요. 아이폰·안드로이드 모두 홈 화면에 추가해 매년 계속 써요 (플레이스토어 앱 없음).
globalThis.ONCORUN_CONFIG = {
  version: "3.13",
  defaultTargetDate: "2026-11-07",
  venue: "연세대 신촌캠퍼스",
  // 주최 표기 출처: https://oncorun1885.com/ (2026-10-24 확인)
  organizers: ["연세암병원 암예방센터", "연세대학교 스포츠응용산업학과", "서대문구"],
  organizerLogos: ["img/organizer-yonsei-cancer.png", "img/organizer-yonsei-university.png", "img/organizer-seodaemun.png"],
  social: {
    instagramHandle: "@oncorun1885",
    instagramUrl: "https://www.instagram.com/oncorun1885/",
    websiteUrl: "https://oncorun1885.com/",
    hashtags: ["#온코런", "#온코런1885", "#연세암병원"],
    highlights: [
      { id: "reels", badge: "Reels", duration: "▶ 영상", theme: "navy", title: "온코런 현장 하이라이트 릴스", sub: "@oncorun1885", url: "https://www.instagram.com/oncorun1885/reels/" },
      { id: "course", badge: "가이드", duration: "▶ 코스", theme: "emerald", title: "신촌캠퍼스 & 안산자락길 코스", sub: "@oncorun1885", url: "https://www.instagram.com/oncorun1885/" },
      { id: "photo", badge: "인증샷", duration: "📷 스냅", theme: "gold", title: "참가·완주 기념 포토 모음", sub: "#온코런1885", url: "https://www.instagram.com/oncorun1885/" }
    ]
  }
};
