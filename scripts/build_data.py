#!/usr/bin/env python3
"""
构建北京地铁 6 条常用线路（22 / 6 / 1八通 / 5 / 10 / 14）的紧凑静态数据文件。
数据源：
- 1/5/6/10/14 号线真实时刻表：BoyInTheSun/beijing-subway-routemap (CC-BY-SA-4.0)
- 站点经纬度：公开北京地铁 GCJ-02 坐标 + 手动补全（22号线及少量新/更名站）
- 22号线（平谷线）：2026-12-26 官方开通试运营参数（大小交路套跑）
"""
import json
import os
import re
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data")
os.makedirs(DATA_DIR, exist_ok=True)

SCRATCH = r"C:\Users\Administrator\.gemini\antigravity\brain\6af47b0b-af98-47f7-a58f-66eff764f629\scratch"
SCHEDULE_CACHE = os.path.join(SCRATCH, "routemap_schedule.json")
AMAP_CACHE = os.path.join(SCRATCH, "amap_bj_coords.json")

SCHEDULE_URL = "https://raw.githubusercontent.com/BoyInTheSun/beijing-subway-routemap/main/wwwroot/data/schedule.json"
AMAP_URL = "https://map.amap.com/service/subway?_1700000000000&srhdata=1100_drw_beijing.json"


def load_json_cached(cache_path, url):
    if os.path.exists(cache_path):
        with open(cache_path, encoding="utf-8") as f:
            return json.load(f)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        raw = r.read().decode("utf-8")
    os.makedirs(os.path.dirname(cache_path), exist_ok=True)
    with open(cache_path, "w", encoding="utf-8") as f:
        f.write(raw)
    return json.loads(raw)


def parse_time_min(raw_t):
    """
    解析 '07:42', '(07:42', '07:40-', '00:15' 等格式。
    返回 (minutes_since_midnight, flags)
    flags: 0=正常停靠, 1=越行不停站('('), 2=在站待避('-')
    """
    s = raw_t.strip()
    flags = 0
    if s.startswith("("):
        flags = 1
        s = s.lstrip("(")
    if s.endswith("-"):
        flags = 2
        s = s.rstrip("-")
    m = re.match(r"^(\d{1,2}):(\d{2})$", s)
    if not m:
        return None, 0
    hh, mm = int(m.group(1)), int(m.group(2))
    total = hh * 60 + mm
    # 凌晨 00:00 ~ 03:30 视为次日延续（1440+），便于排序与插值
    if hh < 4:
        total += 1440
    return total, flags


# 少量高德站点别名或缺失站点的精确 GCJ-02 兜底坐标
MANUAL_COORDS = {
    "运河商务区": (39.91882, 116.66156),
    "通运门": (39.90860, 116.67880),
    "八角游乐园": (39.90744, 116.21268),
    "高碑店": (39.90954, 116.53194),
    "梨园": (39.88394, 116.66865),
    "临河里": (39.87556, 116.67879),
    "土桥": (39.87192, 116.68635),
    "花庄": (39.85595, 116.70441),
    "环球度假区": (39.85200, 116.68190),
    "红庙": (39.91450, 116.47750),
    "丽泽商务区": (39.86504, 116.32645),
    "东管头": (39.86452, 116.31196),
    "菜户营": (39.86580, 116.34224),
    "西铁营": (39.86545, 116.35785),
    "景风门": (39.86552, 116.36880),
    "高家园": (39.97460, 116.48400),
    "福寿岭": (39.92930, 116.16800),
}

# 6 条常用线路配置（顺序即前端 Tab 顺序，快捷键 1~6）
LINE_SPECS = [
    {
        "id": "22",
        "name": "22号线（平谷线）",
        "shortName": "22号线",
        "color": "#e14b8f",
        "mode": "model",
        "isLoop": False,
        "upName": "往 红庙 方向（进城）",
        "downName": "往 平谷 方向（出城）",
    },
    {
        "id": "6",
        "srcKey": "6号线",
        "name": "6号线",
        "shortName": "6号线",
        "color": "#d99b00",
        "mode": "exact",
        "isLoop": False,
        "upSrc": "西行",
        "downSrc": "东行",
        "upName": "往 金安桥 方向（向西/进城）",
        "downName": "往 潞阳 方向（向东/通州）",
        "orderedStations": [
            "金安桥", "苹果园", "杨庄", "西黄村", "廖公庄", "田村", "海淀五路居",
            "慈寿寺", "花园桥", "白石桥南", "二里沟", "车公庄西", "车公庄", "平安里",
            "北海北", "南锣鼓巷", "东四", "朝阳门", "东大桥", "呼家楼", "金台路",
            "十里堡", "青年路", "褡裢坡", "黄渠", "常营", "草房", "物资学院路",
            "运河商务区", "通运门", "北运河西", "北运河东", "郝家府", "东夏园", "潞城", "潞阳"
        ],
    },
    {
        "id": "1",
        "srcKey": "1号线八通线",
        "name": "1号线八通线",
        "shortName": "1号线",
        "color": "#c23a30",
        "mode": "exact",
        "isLoop": False,
        "upSrc": "西行",
        "downSrc": "东行",
        "upName": "往 古城 方向（向西）",
        "downName": "往 环球度假区 方向（向东）",
        "orderedStations": [
            "古城", "八角游乐园", "八宝山", "玉泉路", "五棵松", "万寿路", "公主坟",
            "军事博物馆", "木樨地", "南礼士路", "复兴门", "西单", "天安门西", "天安门东",
            "王府井", "东单", "建国门", "永安里", "国贸", "大望路", "四惠", "四惠东",
            "高碑店", "传媒大学", "双桥", "管庄", "八里桥", "通州北苑", "果园",
            "九棵树", "梨园", "临河里", "土桥", "花庄", "环球度假区"
        ],
    },
    {
        "id": "5",
        "srcKey": "5号线",
        "name": "5号线",
        "shortName": "5号线",
        "color": "#a61c76",
        "mode": "exact",
        "isLoop": False,
        "upSrc": "北行",
        "downSrc": "南行",
        "upName": "往 天通苑北 方向（向北）",
        "downName": "往 宋家庄 方向（向南）",
        "orderedStations": [
            "天通苑北", "天通苑", "天通苑南", "立水桥", "立水桥南", "北苑路北",
            "大屯路东", "惠新西街北口", "惠新西街南口", "和平西桥", "和平里北街",
            "雍和宫", "北新桥", "张自忠路", "东四", "灯市口", "东单", "崇文门",
            "磁器口", "天坛东门", "蒲黄榆", "刘家窑", "宋家庄"
        ],
    },
    {
        "id": "10",
        "srcKey": "10号线",
        "name": "10号线（环线）",
        "shortName": "10号线",
        "color": "#009bc0",
        "mode": "exact",
        "isLoop": True,
        "upSrc": "内环",
        "downSrc": "外环",
        "upName": "内环（顺时针：巴沟→海淀黄庄→国贸→宋家庄）",
        "downName": "外环（逆时针：巴沟→车道沟→公主坟→宋家庄）",
        "orderedStations": [
            "巴沟", "苏州街", "海淀黄庄", "知春里", "知春路", "西土城", "牡丹园",
            "健德门", "北土城", "安贞门", "惠新西街南口", "芍药居", "太阳宫", "三元桥",
            "亮马桥", "农业展览馆", "团结湖", "呼家楼", "金台夕照", "国贸", "双井",
            "劲松", "潘家园", "十里河", "分钟寺", "成寿寺", "宋家庄", "石榴庄",
            "大红门", "角门东", "角门西", "草桥", "纪家庙", "首经贸", "丰台站",
            "泥洼", "西局", "六里桥", "莲花桥", "公主坟", "西钓鱼台", "慈寿寺",
            "车道沟", "长春桥", "火器营"
        ],
    },
    {
        "id": "14",
        "srcKey": "14号线",
        "name": "14号线",
        "shortName": "14号线",
        "color": "#d5a7a1",
        "mode": "exact",
        "isLoop": False,
        "upSrc": "西南行",
        "downSrc": "东北行",
        "upName": "往 张郭庄 方向（向西南）",
        "downName": "往 善各庄 方向（向东北）",
        "orderedStations": [
            "张郭庄", "园博园", "大瓦窑", "郭庄子", "大井", "七里庄", "西局",
            "东管头", "丽泽商务区", "菜户营", "西铁营", "景风门", "北京南站",
            "永定门外", "景泰", "蒲黄榆", "方庄", "十里河", "北工大西门", "平乐园",
            "九龙山", "大望路", "红庙", "金台路", "朝阳公园", "枣营", "东风北桥",
            "将台", "高家园", "望京南", "阜通", "望京", "东湖渠", "来广营", "善各庄"
        ],
    },
]

# 22号线（平谷线）2026-12-26 开通 20 站数据
LINE_22_STATIONS = [
    {"name": "红庙",       "min": 0,  "lat": 39.9145, "lng": 116.4775, "transfer": "14号线"},
    {"name": "慈云寺",     "min": 3,  "lat": 39.9142, "lng": 116.4945},
    {"name": "甘露园",     "min": 6,  "lat": 39.9140, "lng": 116.5125},
    {"name": "定福庄",     "min": 9,  "lat": 39.9135, "lng": 116.5560},
    {"name": "管庄",       "min": 12, "lat": 39.9090, "lng": 116.5990, "transfer": "1号线八通线"},
    {"name": "永顺",       "min": 16, "lat": 39.9165, "lng": 116.6340},
    {"name": "运河商务区",   "min": 19, "lat": 39.9188, "lng": 116.6615, "transfer": "6号线"},
    {"name": "城市副中心", "min": 23, "lat": 39.9068, "lng": 116.6960, "transfer": "6号线/城际"},
    {"name": "芙蓉西路",   "min": 26, "lat": 39.9035, "lng": 116.7160},
    {"name": "潞源",       "min": 29, "lat": 39.9045, "lng": 116.7420},
    {"name": "潞源东",     "min": 32, "lat": 39.9060, "lng": 116.7680, "note": "小交路终点"},
    {"name": "燕郊",       "min": 37, "lat": 39.9465, "lng": 116.8170, "note": "河北段·实名核验"},
    {"name": "神威大街",   "min": 41, "lat": 39.9585, "lng": 116.8350, "note": "河北段·实名核验"},
    {"name": "潮白大街",   "min": 44, "lat": 39.9690, "lng": 116.8540, "note": "河北段·实名核验"},
    {"name": "高楼",       "min": 49, "lat": 39.9870, "lng": 116.8790, "note": "早高峰可能加开临客"},
    {"name": "齐心庄",     "min": 55, "lat": 40.0210, "lng": 116.9230, "note": "河北段·实名核验"},
    {"name": "马坊物流港", "min": 60, "lat": 40.0720, "lng": 117.0120},
    {"name": "马昌营",     "min": 65, "lat": 40.1060, "lng": 117.0580},
    {"name": "国农港",     "min": 70, "lat": 40.1320, "lng": 117.0920},
    {"name": "平谷",       "min": 74, "lat": 40.1445, "lng": 117.1210},
]

# 6 条常用线之间的换乘标注（自动推导 + 常见跨线换乘补充）
EXTRA_TRANSFERS = {
    "金安桥": "S1/11号线",
    "苹果园": "S1号线",
    "慈寿寺": "6/10号线",
    "白石桥南": "9号线",
    "二里沟": "16号线",
    "车公庄": "2号线",
    "平安里": "4/19号线",
    "南锣鼓巷": "8号线",
    "东四": "5/6号线",
    "朝阳门": "2号线",
    "东大桥": "17号线",
    "呼家楼": "6/10号线",
    "金台路": "6/14号线",
    "运河商务区": "6/22号线",
    "管庄": "1/22号线",
    "红庙": "14/22号线",
    "公主坟": "1/10号线",
    "军事博物馆": "9号线",
    "复兴门": "2号线",
    "西单": "4号线",
    "东单": "1/5号线",
    "建国门": "2号线",
    "国贸": "1/10号线",
    "大望路": "1/14号线",
    "立水桥": "13号线",
    "惠新西街南口": "5/10号线",
    "雍和宫": "2号线",
    "崇文门": "2号线",
    "磁器口": "7号线",
    "蒲黄榆": "5/14号线",
    "宋家庄": "5/10/亦庄线",
    "海淀黄庄": "4号线",
    "知春路": "13号线",
    "北土城": "8号线",
    "芍药居": "13号线",
    "三元桥": "首都机场线/12号线",
    "双井": "7号线",
    "十里河": "10/14/17号线",
    "角门西": "4号线",
    "草桥": "19/大兴机场线",
    "西局": "10/14号线",
    "六里桥": "9号线",
    "七里庄": "9号线",
    "北京南站": "4号线",
    "永定门外": "8号线",
    "九龙山": "7号线",
    "望京": "15号线",
}


def compress_trains(raw_dict, st_to_idx):
    """
    将原始列车时刻表压缩为紧凑整数数组：
    每辆车: [[stIdx, min], ...] 或 [[stIdx, min, 1], ...]（1=越行不停靠）
    待避站重复出现时合并为同一站保留离开时间，确保时间单调。
    """
    trains = []
    skipped_stations = set()
    values = raw_dict.values() if isinstance(raw_dict, dict) else raw_dict
    for stops in values:
        arr = []
        for item in stops:
            if not isinstance(item, list) or len(item) < 2:
                continue
            name, t_str = item[0], item[1]
            if name == "通州北关":
                name = "运河商务区"
            if name not in st_to_idx:
                skipped_stations.add(name)
                continue
            mins, flags = parse_time_min(t_str)
            if mins is None:
                continue
            idx = st_to_idx[name]
            # 同一站待避（到达- / 发车）合并，保留发车时间（或保留两者？保留区间更容易插值，合并成单点更简洁）
            if arr and arr[-1][0] == idx:
                arr[-1][1] = max(arr[-1][1], mins)
                continue
            if flags == 1:
                arr.append([idx, mins, 1])  # 越行
            else:
                arr.append([idx, mins])
        if len(arr) >= 2:
            # 修正跨午夜边界（单趟车内时间若突然倒退 > 720 分钟则 +1440）
            for i in range(1, len(arr)):
                if arr[i][1] < arr[i - 1][1] - 720:
                    arr[i][1] += 1440
            trains.append(arr)
    # 按首站发车时间排序
    trains.sort(key=lambda tr: tr[0][1])
    return trains, skipped_stations


def main():
    sch = load_json_cached(SCHEDULE_CACHE, SCHEDULE_URL)
    coords = load_json_cached(AMAP_CACHE, AMAP_URL)
    # 如果 amap_bj_coords.json 是原始高德格式则转字典
    if "l" in coords:
        cdict = {}
        for ln in coords["l"]:
            for st in ln.get("st", []):
                sl = st.get("sl", "")
                if "," in sl:
                    lng, lat = map(float, sl.split(","))
                    cdict[st["n"]] = [round(lat, 5), round(lng, 5)]
        coords = cdict

    # 兼容仍用旧名的上游坐标文件。
    if "通州北关" in coords:
        coords.setdefault("运河商务区", coords["通州北关"])

    lines_index = []
    missing_coords = []

    for spec in LINE_SPECS:
        lid = spec["id"]
        if lid == "22":
            # 22号线参数化模型
            stations_idx = []
            for st in LINE_22_STATIONS:
                stations_idx.append({
                    "name": st["name"],
                    "lat": st["lat"],
                    "lng": st["lng"],
                    "transfer": st.get("transfer") or EXTRA_TRANSFERS.get(st["name"], ""),
                    "note": st.get("note", ""),
                })
            line_data = {
                "id": "22",
                "mode": "model",
                "isLoop": False,
                "upName": spec["upName"],
                "downName": spec["downName"],
                "shortTurnIndex": 10,  # 潞源东
                "firstTrain": 5 * 60 + 30,
                "lastTrainFull": 22 * 60,
                "lastTrainShort": 23 * 60,
                "headways": {
                    "peak": {"full": 9.67, "short": 4.83},
                    "offpeak": {"full": 12.0, "short": 6.0},
                    "weekend": {"full": 12.0, "short": 6.0},
                },
                "cumMin": [st["min"] for st in LINE_22_STATIONS],
                "sourceNote": "2026-12-26 22号线（平谷线）开通试运营官方参数推演模型",
            }
            out_path = os.path.join(DATA_DIR, f"line-{lid}.json")
            with open(out_path, "w", encoding="utf-8") as f:
                json.dump(line_data, f, ensure_ascii=False, separators=(",", ":"))
            print(f"[OK] line-{lid}.json (model) | stations={len(stations_idx)} | size={os.path.getsize(out_path)} B")
        else:
            ordered = spec["orderedStations"]
            st_to_idx = {name: i for i, name in enumerate(ordered)}
            stations_idx = []
            for name in ordered:
                c = coords.get(name) or MANUAL_COORDS.get(name)
                if not c:
                    missing_coords.append(f"{lid}:{name}")
                    c = [39.9042, 116.4074]
                stations_idx.append({
                    "name": name,
                    "lat": round(c[0], 5),
                    "lng": round(c[1], 5),
                    "transfer": EXTRA_TRANSFERS.get(name, ""),
                    "note": "暂缓开通" if name in ("通运门", "高家园") else "",
                })

            src_key = spec["srcKey"]
            wd_up, sk1 = compress_trains(sch["工作日"][src_key][spec["upSrc"]], st_to_idx)
            wd_dn, sk2 = compress_trains(sch["工作日"][src_key][spec["downSrc"]], st_to_idx)
            we_up, sk3 = compress_trains(sch["双休日"][src_key][spec["upSrc"]], st_to_idx)
            we_dn, sk4 = compress_trains(sch["双休日"][src_key][spec["downSrc"]], st_to_idx)
            skipped = sk1 | sk2 | sk3 | sk4

            line_data = {
                "id": lid,
                "mode": "exact",
                "isLoop": spec["isLoop"],
                "upName": spec["upName"],
                "downName": spec["downName"],
                "weekday": {"up": wd_up, "down": wd_dn},
                "weekend": {"up": we_up, "down": we_dn},
                "sourceNote": "开源真实时刻表数据来源：BoyInTheSun/beijing-subway-routemap (CC-BY-SA-4.0)",
            }
            out_path = os.path.join(DATA_DIR, f"line-{lid}.json")
            with open(out_path, "w", encoding="utf-8") as f:
                json.dump(line_data, f, ensure_ascii=False, separators=(",", ":"))
            print(
                f"[OK] line-{lid}.json (exact) | stations={len(ordered)} | "
                f"wd={len(wd_up)}/{len(wd_dn)} we={len(we_up)}/{len(we_dn)} | "
                f"size={os.path.getsize(out_path)//1024} KB | skipped={skipped or 'none'}"
            )

        lines_index.append({
            "id": lid,
            "name": spec["name"],
            "shortName": spec["shortName"],
            "color": spec["color"],
            "mode": spec["mode"],
            "isLoop": spec["isLoop"],
            "upName": spec["upName"],
            "downName": spec["downName"],
            "stations": stations_idx,
        })

    idx_path = os.path.join(DATA_DIR, "lines-index.json")
    with open(idx_path, "w", encoding="utf-8") as f:
        json.dump(lines_index, f, ensure_ascii=False, separators=(",", ":"))
    print(f"[OK] lines-index.json | lines={len(lines_index)} | size={os.path.getsize(idx_path)//1024} KB")
    if missing_coords:
        print("[WARN] Missing coords:", missing_coords)
    else:
        print("[OK] All station coordinates resolved (0 missing).")


if __name__ == "__main__":
    main()
