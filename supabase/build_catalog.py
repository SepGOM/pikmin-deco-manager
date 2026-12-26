#!/usr/bin/env python3
"""src/catalog.json에서 통계 기준 목록 SQL(02_catalog.sql)을 만든다.

    python3 supabase/build_catalog.py

데코 구성이 바뀌면 다시 만들어 SQL Editor에서 실행한다.
데코 관리 화면에서 게시를 시작한 뒤(06_catalog_publish.sql)에는 서버가 직접 갱신하므로 실행하지 않는다. 색 이름은 서버에서 쓰는 코드로 바꾼다.
"""
import datetime
import json
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
COLORS = {'빨강': 'red', '노랑': 'yellow', '파랑': 'blue', '보라': 'purple',
          '하양': 'white', '날개': 'wing', '바위': 'rock', '얼음': 'ice'}


def released(x, today):
    """앱의 isReleased와 같은 규칙: 숨김이 아니거나 공개일이 지났으면 공개."""
    return not x.get('hidden') or bool(x.get('openOn') and x['openOn'] <= today)


def quote(text):
    return "'" + str(text).replace("'", "''") + "'"


def main():
    catalog = json.loads((HERE.parent / 'src' / 'catalog.json').read_text(encoding='utf-8'))
    today = datetime.date.today().isoformat()
    rows = []
    for section in ('locations', 'specialGroups'):
        for group in catalog[section]:
            if not released(group, today):
                continue
            for item in group['items']:
                if not released(item, today):
                    continue
                for color in item['colors']:
                    count = (item.get('colorTargets') or {}).get(color) or 1
                    for slot in range(count):
                        rows.append('(%s,%s,%d,%s,%s,%s,%s,%d)' % (
                            quote(item['id']), quote(COLORS[color]), slot, quote(item['name']),
                            quote(group['name']), quote(section),
                            'true' if item.get('isRare') else 'false', catalog['version']))
    sql = ('-- build_catalog.py가 만든 파일. 직접 고치지 않는다.\n'
           'begin;\n'
           'delete from private.catalog_combos;\n'
           'insert into private.catalog_combos '
           '(item_id, color, slot, name, group_name, section, is_rare, catalog_version) values\n'
           + ',\n'.join(rows) + ';\ncommit;\n')
    (HERE / '02_catalog.sql').write_text(sql, encoding='utf-8')
    print('만듦: 02_catalog.sql (%d칸)' % len(rows))


if __name__ == '__main__':
    main()
