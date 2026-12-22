#!/usr/bin/env python3
"""KPX 시간별 전력수요 + 기상청 ASOS 시간별 기온 → '전력수요 예측모형 연구' 앱용 CSV

사용 예:
  python kpx_to_app.py --demand 시간별_전국_전력수요량.csv --temp 서울_ASOS.csv -o kpx_app.csv
  python kpx_to_app.py --demand kpx_2024.csv kpx_2025.csv --temp 서울_ASOS.csv -o kpx_app.csv
  python kpx_to_app.py --demand kpx.csv --temp asos_전국.csv --weights 108=0.5,159=0.15,143=0.1,156=0.1,133=0.15 -o kpx_app.csv

출력 열: 시각,부하_MW,기온_C,공휴일   (시각 = 'YYYY-MM-DD HH:00', 구간 시작 시각, 1시간 간격)

- 수요 파일: 한국전력거래소_시간별 전국 전력수요량(공공데이터포털). 날짜 1열 + 1시~24시 24열의 가로형,
  또는 '일시,수요' 세로형 모두 읽습니다. KPX의 'N시'는 (N-1)시~N시 구간이므로 (N-1):00으로 바꿉니다.
- 기온 파일: 기상자료개방포털 종관기상관측(ASOS) 시간자료 CSV. '지점', '일시', '기온' 열을 이름으로 찾습니다.
  여러 지점이 들어 있으면 --weights 비율로 가중평균합니다(없으면 단순 평균). 3시간 이하 결측은 선형 보간합니다.
- 공휴일: --holidays 파일(날짜 한 줄에 하나)이 없으면 파이썬 holidays 패키지의 한국 공휴일(음력·대체공휴일 포함)을 씁니다.
  pip install holidays
"""
import argparse, csv, datetime as dt, io, re, sys
from collections import defaultdict


def read_csv(path):
    raw = open(path, 'rb').read()
    for enc in ('utf-8-sig', 'cp949', 'euc-kr'):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    else:
        sys.exit(f'{path}: 인코딩을 알 수 없습니다(UTF-8, CP949 모두 실패).')
    rows = [r for r in csv.reader(io.StringIO(text)) if any(c.strip() for c in r)]
    return rows[0], rows[1:]


def parse_date(s):
    s = s.strip().replace('/', '-').replace('.', '-')
    m = re.match(r'^(\d{4})-?(\d{1,2})-?(\d{1,2})(?:[ T](\d{1,2})(?::(\d{2}))?)?', s)
    if not m:
        return None
    y, mo, d, h, mi = m.groups()
    return dt.datetime(int(y), int(mo), int(d), int(h or 0), int(mi or 0))


def num(s):
    s = s.strip().replace(',', '')
    try:
        return float(s)
    except ValueError:
        return None


def read_demand(path):
    head, rows = read_csv(path)
    hcols = {}
    for j, h in enumerate(head):
        m = re.fullmatch(r'\s*(\d{1,2})\s*(시|h|H)?\s*', h)
        if m and 1 <= int(m.group(1)) <= 24:
            hcols[int(m.group(1))] = j
    out = {}
    if len(hcols) == 24:  # 가로형: 날짜 + 1시..24시
        dcol = next(j for j in range(len(head)) if j not in hcols.values() and parse_date(rows[0][j]))
        for r in rows:
            d = parse_date(r[dcol])
            if not d:
                continue
            for h, j in hcols.items():
                v = num(r[j]) if j < len(r) else None
                if v is not None:
                    out[d.replace(hour=0) + dt.timedelta(hours=h - 1)] = v
    else:  # 세로형: 일시, 수요
        dcol = next(j for j in range(len(head)) if parse_date(rows[0][j]))
        vcol = next(j for j, h in enumerate(head) if j != dcol and ('수요' in h or 'MW' in h.upper() or 'load' in h.lower()))
        for r in rows:
            d, v = parse_date(r[dcol]), num(r[vcol])
            if d and v is not None:
                out[d] = v
    if not out:
        sys.exit(f'{path}: 수요 값을 읽지 못했습니다. 열 이름을 확인하세요: {head}')
    return out


def read_temp(paths, weights):
    series = defaultdict(dict)
    for p in paths:
        head, rows = read_csv(p)
        find = lambda key: next((j for j, h in enumerate(head) if key in h), None)
        sc, dc, tc = find('지점'), find('일시'), find('기온')
        if dc is None or tc is None:
            sys.exit(f'{p}: "일시" 또는 "기온" 열이 없습니다. 열 이름: {head}')
        for r in rows:
            d, v = parse_date(r[dc]), num(r[tc]) if tc < len(r) else None
            if d is None or v is None:
                continue
            st = r[sc].strip() if sc is not None else p
            series[st][d.replace(minute=0)] = v
    stations = sorted(series)
    w = {s: weights.get(s, 0 if weights else 1) for s in stations}
    if weights:
        missing = [s for s in weights if s not in series]
        if missing:
            sys.exit(f'--weights의 지점 {missing}이(가) 기온 파일에 없습니다. 파일에 있는 지점: {stations}')
    print('기온 지점과 가중치:', ', '.join(f'{s}={w[s]:g}' for s in stations if w[s]))
    return series, w


def weighted_temp(series, w, t):
    num_, den = 0.0, 0.0
    for s, wt in w.items():
        if wt and t in series[s]:
            num_ += wt * series[s][t]
            den += wt
    tot = sum(v for v in w.values() if v)
    return num_ / den if den >= tot - 1e-9 else None  # 모든 지점 값이 있을 때만(조용한 재가중 없음)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--demand', required=True, nargs='+', help='KPX 수요 파일(연도별 여러 개 가능)')
    ap.add_argument('--temp', required=True, nargs='+')
    ap.add_argument('--weights', default='', help='지점번호=비율,... 예: 108=0.5,159=0.2')
    ap.add_argument('--holidays', help='공휴일 날짜 파일(한 줄에 YYYY-MM-DD 하나)')
    ap.add_argument('-o', '--out', default='kpx_app.csv')
    a = ap.parse_args()

    weights = {k.strip(): float(v) for k, v in (x.split('=') for x in a.weights.split(',') if x.strip())}
    dem = {}
    for p in a.demand:
        dem.update(read_demand(p))
    series, w = read_temp(a.temp, weights)

    t0, t1 = min(dem), max(dem)
    hours = int((t1 - t0).total_seconds() // 3600) + 1
    times = [t0 + dt.timedelta(hours=k) for k in range(hours)]
    gaps = [t for t in times if t not in dem]
    if gaps:
        sys.exit(f'수요 결측 {len(gaps)}시간: {gaps[0]} 등. 원본을 확인하세요.')

    temp = [weighted_temp(series, w, t) for t in times]
    k, filled = 0, 0
    while k < len(temp):  # 3시간 이하 결측만 선형 보간
        if temp[k] is None:
            e = k
            while e < len(temp) and temp[e] is None:
                e += 1
            if k == 0 or e == len(temp) or e - k > 3:
                sys.exit(f'기온 결측이 {times[k]}부터 {e - k}시간 이어집니다(3시간 초과 또는 맨 앞·뒤). 기온 파일 기간을 수요와 맞추세요.')
            for j in range(k, e):
                temp[j] = temp[k - 1] + (temp[e] - temp[k - 1]) * (j - k + 1) / (e - k + 1)
            filled += e - k
            k = e
        k += 1

    if a.holidays:
        hol = {parse_date(l).date() for l in open(a.holidays, encoding='utf-8-sig') if parse_date(l)}
    else:
        try:
            import holidays
        except ImportError:
            sys.exit('공휴일 정보가 필요합니다: pip install holidays  (또는 --holidays 파일 지정)')
        hol = set(holidays.KR(years=range(t0.year, t1.year + 1)).keys())

    with open(a.out, 'w', encoding='utf-8', newline='') as f:
        f.write('시각,부하_MW,기온_C,공휴일\n')
        for t, T in zip(times, temp):
            f.write(f'{t:%Y-%m-%d %H}:00,{dem[t]:.0f},{T:.1f},{1 if t.date() in hol else 0}\n')
    nh = len({t.date() for t in times if t.date() in hol})
    print(f'{a.out}: {hours:,}시간 ({t0:%Y-%m-%d} ~ {t1:%Y-%m-%d}), 공휴일 {nh}일, 보간한 기온 {filled}시간')
    if hours < 5 * 168:
        print('주의: 앱은 최소 5주(840시간)가 필요합니다.')


if __name__ == '__main__':
    main()
