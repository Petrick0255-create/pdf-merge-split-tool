# PDF 분할·합본 제작기

PDF 합치기·나누기, PDF→PNG, PNG→PDF 변환을 한 페이지에서 처리하는 웹앱입니다.
선택한 파일은 서버에 업로드되지 않고 사용자의 브라우저 안에서만 처리됩니다.

## 기능

- 여러 PDF의 순서를 바꿔 하나의 PDF로 저장
- PDF 전체 페이지 수 자동 확인
- `1~4 / 5~8 / 9~` 형식으로 범위별 분할
- 분할 PDF 여러 개를 ZIP 하나로 저장
- 여러 PDF의 전체 페이지를 PNG로 변환하고 ZIP 저장
- PNG 여러 장의 순서를 바꿔 한 장당 한 페이지인 PDF로 저장
- PDF→PNG 해상도 150·200·300 DPI 선택
- PC·태블릿·휴대전화 대응

## 내 컴퓨터에서 실행

Node.js 22 이상을 설치하고 이 폴더에서 다음 명령을 실행합니다.

```bash
npm install
npm run dev
```

터미널에 표시되는 주소를 브라우저에서 엽니다.

## Render에 무료 게시

### 1. GitHub 저장소 준비

1. GitHub에서 오른쪽 위 `+` → `New repository`를 누릅니다.
2. 저장소 이름을 `pdf-merge-split-tool`처럼 입력해 저장소를 만듭니다.
3. ZIP의 압축을 풀고 내부 파일 전체를 저장소 최상위에 올립니다.
4. GitHub 첫 화면에서 `package.json`과 `render.yaml`이 바로 보이는지 확인합니다.

GitHub Desktop을 사용한다면 압축을 푼 폴더를 `Add local repository`로 추가한 뒤
`Commit to main` → `Publish repository`를 누르면 됩니다.

### 2. Render에서 배포

1. https://dashboard.render.com/ 에 로그인합니다.
2. `New +` → `Blueprint`를 선택합니다.
3. GitHub 연결을 허용하고 방금 만든 저장소를 선택합니다.
4. Render가 `render.yaml`을 읽으면 `Deploy Blueprint`를 누릅니다.
5. 상태가 `Live`가 되면 표시된 `https://...onrender.com` 주소로 접속합니다.

`render.yaml`에 무료 인스턴스, 빌드 명령, 실행 명령이 들어 있으므로
환경 변수나 API 키는 추가하지 않아도 됩니다.

### Web Service로 직접 만들 때 입력값

- Language: Node
- Branch: main
- Build Command: `npm ci && npx vinext build`
- Start Command: `npx vinext start`
- Instance Type: Free
- Health Check Path: `/`
- 환경 변수: `NODE_VERSION` = `22.13.0`

## 수정 후 다시 게시

코드를 수정해 GitHub의 main 브랜치에 올리면 Render가 자동으로 다시 배포합니다.
자동 배포를 껐다면 Render에서 `Manual Deploy` → `Deploy latest commit`을 누릅니다.

## 알아둘 점

- 암호가 설정된 PDF는 먼저 암호를 해제해야 합니다.
- 300 DPI PNG 변환은 선명하지만 페이지가 많으면 시간과 메모리를 많이 사용합니다.
- 매우 큰 파일은 무료 서버 문제가 아니라 사용자 기기의 브라우저 메모리 한계에 걸릴 수 있습니다.
- PNG→PDF는 이미지 비율에 따라 A4 세로 또는 가로 페이지에 맞춰 배치합니다.
- 무료 Web Service는 오래 접속하지 않은 뒤 첫 접속이 다소 느릴 수 있습니다.

## 주요 파일

- `app/page.tsx`: 기능과 화면
- `app/globals.css`: 디자인과 모바일 반응형 스타일
- `app/layout.tsx`: 페이지 제목과 설명
- `render.yaml`: Render 자동 배포 설정
- `package.json`: 실행 라이브러리와 명령
