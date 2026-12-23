# 보안 안내

## 이 저장소에 없는 것
- API 키, 토큰, 비밀번호, 개인 이메일은 코드와 커밋 기록 어디에도 없습니다. 커밋 작성자 이메일은 GitHub noreply 주소입니다.
- 실제 전력·기온 자료도 올리지 않습니다. 앱에 올린 자료는 사용자의 브라우저 안에서만 계산하고 어떤 서버로도 보내지 않습니다.

## 앱에 들어간 보호 장치
- **콘텐츠 보안 정책(CSP)**: 두 페이지 모두 같은 주소의 파일만 불러오고(`connect-src 'self'`), 외부로 자료를 보내는 연결·폼 전송·플러그인을 막습니다. 예외는 Google 글꼴뿐입니다.
- **외부 라이브러리 최소화**: 엑셀은 브라우저 내장 기능으로 직접 읽습니다(취약점이 알려진 SheetJS 0.18.5 제거). TensorFlow.js와 ONNX Runtime은 저장소 안의 고정 사본을 씁니다.
- **브라우저 저장은 선택**: 월간·연간 전망 앱은 "이 브라우저에 자료 기억하기"를 켰을 때만 자료를 그 기기에 저장하며, "저장된 자료 지우기"로 바로 지울 수 있습니다.
- **리퍼러 차단**: 다른 사이트로 이동할 때 주소를 넘기지 않습니다.
- **비밀 값 검사**: 푸시와 풀 리퀘스트마다 GitHub Actions가 gitleaks로 키·토큰 노출을 검사합니다.
- `.gitignore`가 `.env`, 키 파일, 엑셀·자료 폴더를 커밋에서 뺍니다.

## 나중에 API 키를 써야 한다면
공공데이터포털 serviceKey 같은 값은 코드나 파일에 적지 말고 환경 변수로 넘기세요.

```bash
export DATA_GO_KR_KEY='발급받은 키'
```

정적 웹앱(GitHub Pages)에 넣은 키는 누구나 볼 수 있으므로, 키가 필요한 호출은 앱이 아니라 내 PC의 스크립트(`tools/`)에서만 하세요.

## 계정에서 켜 둘 것 (GitHub 설정)
1. 계정 **Settings → Password and authentication → Two-factor authentication** 켜기
2. 저장소 **Settings → Security(Advanced Security) → Secret Protection**과 **Push protection** 켜기
3. 같은 화면의 **Dependabot alerts** 켜기

## 키가 새었다고 생각되면
그 키를 발급처에서 **즉시 폐기·재발급**하세요. 커밋을 지워도 이미 복사됐을 수 있어서 폐기가 먼저입니다.
