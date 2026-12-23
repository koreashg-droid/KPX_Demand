# KPX_Demand · 전력수요 예측 웹앱

| 앱 | 주소 | 내용 |
|---|---|---|
| 시간별 예측모형 연구 | https://koreashg-droid.github.io/KPX_Demand/ | 8개 모형(Holt-Winters, STL, XGBoost, LSTM, Chronos-Bolt 등) 시간별 예측·검증 |
| 월간·연간 전력수요 전망 | https://koreashg-droid.github.io/KPX_Demand/outlook/ | 주차별 최대전력·월평균 전망, 최근 5개년 실적표, 과거 추이, 2개년 연중 주별 전망 |

두 앱 모두 브라우저 안에서만 계산하며 올린 자료는 밖으로 보내지 않습니다. 보안 장치와 권장 설정은 [SECURITY.md](SECURITY.md)를 보세요. 휴대폰·PC에서 "앱으로 설치"하면 오프라인에서도 열립니다.

## 월간·연간 전망 앱 (`outlook/`)
- 입력: 시간별 또는 일별 시장수요(총수요 선택), 8개 도시 기온(ASOS 파일 그대로 가능), 습도·풍속(선택). CSV·TSV·XLSX, 여러 파일을 날짜로 합침.
- 모형: 기온/체감온도 Reg-ARIMA, NNAR, Random Forest, XGBoost, 시계열+RF Hybrid, 외부(SELF) 결과 입력.
- 기상 시나리오: 과거 30년 같은 날짜 기온 + 기후 추세 보정, 기상청 낮음·비슷·높음 확률 가중. 동·하계 보수 분위.
- 주는 일~토, 목요일이 속한 달로 셈. 월 최대는 주별 최대의 최댓값.
- 파일: `outlook/index.html`(화면), `engine.js`(계산 워커), `models.js`(수학), `data.js`(자료 읽기·합성 표본), `holidays.js`(2000~2030 공휴일).

---

# 전력수요 예측모형 연구

시간별 전력수요를 여덟 가지 모형으로 예측하고 정확도를 비교하는 웹앱입니다. 서버 없이 브라우저 안에서 모든 계산을 하며, 휴대폰과 PC에 앱으로 설치하면 오프라인에서도 작동합니다.

## 앱으로 설치하기

- **안드로이드, PC 크롬·엣지**: 페이지 위쪽의 **앱으로 설치** 버튼을 누르거나, 주소창 오른쪽의 설치 아이콘을 누릅니다.
- **아이폰·아이패드 사파리**: 공유 버튼 → **홈 화면에 추가**.

처음 열 때 앱 파일과 Chronos-Bolt 모형(약 36 MB)을 내려받아 저장합니다. 그다음부터는 네트워크 없이도 작동합니다.

## 모형

| 모형 | 방식 | 기온 사용 |
|---|---|---|
| 계절 나이브 | 1주 전 같은 시각의 부하 (기준선) | 아니요 |
| 홀트-윈터스 | 168시간 계절성분 지수평활 | 아니요 |
| 다중회귀 | 시각·요일·공휴일·냉난방도·24/168시간 전 부하, 릿지 회귀 | 예 |
| STL+기온 | 강건 STL 분해와 시간대별 기온 효과를 번갈아 추정 | 예 |
| XGBoost | XGBoost 히스토그램 알고리즘을 JS로 구현(트리 300개, 깊이 5) | 예 |
| LSTM | TensorFlow.js, 24시간 시퀀스 → 전일 대비 변화량 | 예 |
| Chronos-Bolt | Amazon chronos-bolt-mini를 ONNX·int8로 변환, 제로샷 | 아니요 |
| 앙상블 | 위 다섯 개(다중회귀~Chronos-Bolt) 평균 | — |

## 데이터

- **합성 표본 2026**: 한국의 여름·겨울 이중 피크를 흉내 낸 가상 데이터입니다. 실제 계통 실적이 아닙니다.
- **ERCOT 실측 2025**: 미국 텍사스 전력망. 수요는 EIA-930(Catalyst Cooperative PUDL 정제), 기온은 ERA5(Open-Meteo) 4개 도시 인구가중 평균입니다. 출처: [Arimancy/ercot-hourly-demand-weather](https://huggingface.co/datasets/Arimancy/ercot-hourly-demand-weather), CC BY 4.0. 시각은 UTC−6 고정입니다.
- **직접 올리기**: `시각,부하(MW 또는 GW),기온(°C),공휴일(0/1)` 형식의 CSV. 1시간 간격, 최소 5주.

### KPX(한국전력거래소) 데이터 만들기

`tools/kpx_to_app.py`가 공공데이터포털의 [한국전력거래소_시간별 전국 전력수요량](https://www.data.go.kr/data/15065266/fileData.do)과 [기상자료개방포털](https://data.kma.go.kr) ASOS 시간별 기온을 앱용 CSV로 합칩니다. 한국 공휴일(음력·대체공휴일 포함)도 표시합니다.

```bash
pip install holidays
python tools/kpx_to_app.py --demand kpx_2024.csv kpx_2025.csv --temp asos.csv -o kpx_app.csv
```

## 검증 결과 (ERCOT 2025, 42주, 학습 8주, 1주 예측, 평균 MAPE)

LSTM 2.89% · 앙상블 2.93% · XGBoost 3.16% · 다중회귀 3.47% · STL+기온 3.75% · Chronos-Bolt 5.36% · 계절 나이브 6.77% · 홀트-윈터스 11.37%

예측 구간에 실제 관측 기온을 넣었으므로 운영 환경보다 오차가 작게 나옵니다. 한국 KPX 데이터로는 아직 검증하지 않았습니다.

## 파일 구성

- `index.html`: 앱 화면과 통계 모형
- `ml.js`: XGBoost, LSTM, Chronos-Bolt
- `sw.js`, `manifest.webmanifest`, `icons/`: 앱 설치와 오프라인 작동
- `vendor/tf.min.js`: TensorFlow.js 4.22.0 (Apache 2.0)
- `ort/`: ONNX Runtime Web 1.20.1 (MIT)
- `chronos/`: [amazon/chronos-bolt-mini](https://huggingface.co/amazon/chronos-bolt-mini) (Apache 2.0)를 ONNX로 변환하고 int8로 양자화한 파일
- `ercot_2025.csv`: ERCOT 2025 데이터 (CC BY 4.0)
- `tools/kpx_to_app.py`: KPX·기상청 데이터 변환 스크립트

로컬에서 실행하려면 이 폴더에서 `python -m http.server`를 실행하고 `http://localhost:8000`을 엽니다. 파일을 더블클릭해 열면 모형 파일을 불러오지 못합니다.
