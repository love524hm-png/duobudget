# DuoBudget 💕 커플 가계부

카드 사용내역만 넣으면 자동 정리되는 커플 가계부 웹앱

## 🚀 배포 방법 (3가지)

---

### 방법 1: Vercel 배포 (가장 쉬움, 추천)

#### 준비물
- GitHub 계정
- Vercel 계정 (무료, [vercel.com](https://vercel.com))

#### 순서

1. **GitHub에 코드 올리기**
   ```bash
   # GitHub에서 새 저장소 생성 (예: duobudget)
   # 그 다음:
   cd duobudget
   git init
   git add .
   git commit -m "initial commit"
   git branch -M main
   git remote add origin https://github.com/내아이디/duobudget.git
   git push -u origin main
   ```

2. **Vercel에서 배포**
   - [vercel.com](https://vercel.com) 접속 → "Add New Project"
   - GitHub 연결 → duobudget 저장소 선택
   - "Deploy" 클릭
   - 2분 후 `https://duobudget-xxx.vercel.app` 주소 생성!

3. **폰에서 앱처럼 설치**
   - 폰 브라우저에서 Vercel 주소 접속
   - **iPhone**: 공유 버튼 → "홈 화면에 추가"
   - **Android**: 메뉴(⋮) → "홈 화면에 추가" 또는 자동 팝업

---

### 방법 2: 내 컴퓨터에서 바로 실행

```bash
# 1. 압축 풀기
unzip duobudget.zip
cd duobudget

# 2. 패키지 설치
npm install

# 3. 실행
npm run dev

# 4. 브라우저에서 접속
# http://localhost:3000
```

같은 와이파이에서 폰으로 보려면:
```bash
# 터미널에 뜨는 Network 주소 (예: http://192.168.0.5:3000) 를
# 폰 브라우저에 입력
```

---

### 방법 3: Netlify / Cloudflare Pages

Vercel과 거의 동일한 순서입니다:
1. GitHub에 코드 올리기
2. Netlify/Cloudflare에서 GitHub 연결
3. Build command: `npm run build`
4. Output directory: `.next`
5. 배포 완료

---

## 📱 모바일 앱처럼 쓰는 법

배포 후 폰 브라우저에서 접속하면 자동으로 모바일 최적화된 화면이 보입니다.

**홈 화면에 추가하면:**
- 앱 아이콘 생성
- 전체 화면으로 실행 (브라우저 주소창 숨김)
- 앱 전환기에 별도 앱으로 표시

---

## 🎮 데모 기능

현재 버전은 **데모 데이터**가 포함되어 있어 바로 체험할 수 있습니다:

- 📊 **대시보드**: 수입/지출/공동생활비/목표 현황
- 💳 **거래**: 직접 입력, 텍스트 붙여넣기, 이미지 업로드
- 🔍 **검토**: 자동 분류된 거래를 검토/수정/일괄 처리
- 🎯 **목표**: 예산, 저축, 상환, 이벤트 자금 관리
- 📈 **리포트**: 월간 요약, 카테고리 분석, 추세
- ⚙️ **규칙**: 자동 분류 키워드 규칙 관리

---

## 🔧 기술 스택

- Next.js 14 (App Router)
- TypeScript
- Tailwind CSS
- Recharts (차트)
- PWA (설치 가능한 웹앱)

---

## 📂 폴더 구조

```
duobudget/
├── app/
│   ├── layout.tsx      # HTML 레이아웃 + PWA 메타
│   ├── page.tsx         # 메인 페이지
│   └── globals.css      # 전체 스타일
├── components/
│   └── DuoBudgetApp.tsx # 메인 앱 (전체 UI + 로직)
├── public/
│   ├── manifest.json    # PWA 매니페스트
│   ├── icon-192.png     # 앱 아이콘
│   └── icon-512.png     # 앱 아이콘 (큰 버전)
├── package.json
├── next.config.js
├── tailwind.config.ts
└── tsconfig.json
```
