// 수정 배포마다 version을 올립니다. 화면 표시와 서비스워커 캐시가 이 값을 함께 사용합니다.
// 온코런은 PWA(웹앱) 전용이에요. 아이폰·안드로이드 모두 홈 화면에 추가해 매년 계속 써요 (플레이스토어 앱 없음).
globalThis.ONCORUN_CONFIG = {
  version: "3.16",
  defaultTargetDate: "2026-11-07",
  venue: "연세대 신촌캠퍼스",
  // 주최 표기 출처: https://oncorun1885.com/ (2026-10-24 확인)
  organizers: ["연세암병원 암예방센터", "연세대학교 스포츠응용산업학과", "서대문구"],
  organizerLogos: ["img/organizer-yonsei-cancer.png", "img/organizer-yonsei-university.png", "img/organizer-seodaemun.png"],
  donation: {
    title: "연세암병원 암예방센터 발전기부금 (온코런)",
    recipient: "연세대학교 의료원 발전기금사무국 (고유번호 110-82-00472)",
    fundCode: "DHBD37",
    url: "https://secure.donus.org/severance/pay/step1_direct?dontype=DHBD37&theme=DHBD37",
    qrImage: "img/qr-donation.svg",
    tel: "02-2228-1085"
  },
  social: {
    instagramHandle: "@oncorun1885",
    instagramUrl: "https://www.instagram.com/oncorun1885/",
    websiteUrl: "https://oncorun1885.com/",
    hashtags: ["#온코런", "#온코런1885", "#연세암병원"],
    highlights: [
      { id: "reels", badge: "Reels", duration: "▶ 영상", theme: "navy", title: "현장 하이라이트 릴스", sub: "@oncorun1885", url: "https://www.instagram.com/oncorun1885/reels/" },
      { id: "course", badge: "가이드", duration: "▶ 코스", theme: "royal", title: "캠퍼스·안산 코스 안내", sub: "@oncorun1885", url: "https://www.instagram.com/oncorun1885/" },
      { id: "photo", badge: "인증샷", duration: "📷 스냅", theme: "gold", title: "참가·완주 포토 모음", sub: "#온코런1885", url: "https://www.instagram.com/oncorun1885/" }
    ]
  },
  pastEvents: [
    {
      edition: 2,
      year: 2026,
      title: "제2회 온코런",
      slogan: "다시 뛰는 삶, 함께 걷는 희망",
      date: "2026년 11월 7일 (토) 오전 8:00",
      venue: "연세대학교 신촌캠퍼스 대운동장 및 안산자락길 일대",
      courses: "걷기 3.2km (교내 순환 코스) · 달리기 5km (안산자락길 반환 코스)",
      participants: "암 환우와 가족, 의료진, 시민, 후원 기관·기업 임직원 등 1,100여 명",
      donation: "참가비 전액 연세암병원 암예방센터 발전기금 기부",
      highlights: [
        "암 예방을 위한 ‘나에게 맞는 중강도 운동’ 직접 체험 및 페이스 안내 웹앱 운영",
        "암 예방·재활·운동을 주제로 한 전문가 건강강좌 및 사전 몸풀기 프로그램 진행",
        "연세암병원 암예방센터·연세대 스포츠응용산업학과·서대문구 공동 주최 및 건강 홍보 부스 운영"
      ]
    },
    {
      edition: 1,
      year: 2025,
      title: "제1회 온코런",
      slogan: "암 예방과 치유를 향한 첫걸음",
      date: "2025년 11월 8일 (토) 오전 8:00",
      venue: "연세대학교 신촌캠퍼스 및 안산자락길 일대",
      courses: "걷기 3.2km (교내 순환 코스) · 달리기 5km (안산자락길 코스)",
      participants: "암 생존자, 가족, 의료진, 지역주민 등 900여 명",
      donation: "참가비 전액 연세암병원 암예방센터 발전기금 기부",
      highlights: [
        "종양학(Oncology)과 달리기(Run)를 결합한 연세암병원 사회공헌 기부 마라톤 첫 개최",
        "규칙적인 신체활동이 암 예방·재발 방지·생존율 향상에 기여한다는 과학적 가치 확산",
        "암 생존자와 가족, 의료진, 시민이 함께 걷고 달리며 연대와 일상 복귀 응원"
      ]
    }
  ]
};
