#!/usr/bin/env python3
"""src/(개발 원본)에서 베타·관리자용 파일과 웹 배포본(docs/)을 만든다.

원본은 src/ 아래에 나뉘어 있다.
    src/template.html   화면 뼈대({{CSS}}, {{JS}} 자리와 아이콘·도움말·기록·구성 자리)
    src/css/style.css   스타일
    src/js/*.js         스크립트 조각(파일 이름 순서대로 한 함수 안에 이어 붙인다)
    src/catalog.json    기본 카테고리 구성
index_beta.html, index_admin.html, docs/index.html은 모두 만들어지는 결과물이라 직접 고치지 않는다.

    python3 build.py --admin          # 개발 중: 베타와 관리자용만 다시 만들기
    python3 build.py                  # 배포: 베타, 관리자용, docs/index.html 모두 다시 만들기
    python3 build.py 백업.json         # 백업의 구성을 기본값으로 넣고 모두 만들기
    python3 build.py --pull --admin   # 운영 서버의 게시본을 src/catalog.json에 받고 만들기

데코 관리 화면에서 게시를 시작한 뒤에는 구성의 원본이 서버다. src/catalog.json을 손으로 고치거나
백업으로 바꿔도, 더 새 판을 받은 앱에는 반영되지 않는다.

docs/ 폴더가 GitHub Pages로 공개되는 부분이다. 푸시해야 사용자에게 반영된다.

백업에서는 카테고리 구성만 가져오며, 보유 수 같은 개인 기록은 넣지 않는다.
이미 배포한 데코를 합치거나 지우면 기록이 끊기므로, 그때는 src/js/02-migration.js의
MERGED_ITEMS에 옮길 규칙을 추가해야 한다.

앱 안의 도움말은 도움말.md를 고치면 만들 때마다 자동으로 반영된다.
도움말 그림은 assets/help/에 두고 도움말.md에 한 줄로 ![설명](assets/help/파일.webp)처럼 쓴다.
배포할 때 docs/assets/help/로 복사된다.
앱의 업데이트 기록은 업데이트.md에서 가져오며, 맨 위 제목의 버전 번호가 앱에 보이는 버전이 된다.
새로 배포할 때는 맨 위에 "## 버전 (날짜)" 항목(예: "## 1.1.1 (2026-12-09)")을 추가하고,
지난 항목은 지우거나 고치지 않는다. 버전은 큰 개편이면 앞자리, 새 기능이면 가운데, 수정·다듬기면
끝자리를 올리고 뒷자리는 0으로 돌린다.
"""
import ast
import hashlib
import base64
import html
import json
import pathlib
import re
import shutil
import struct
import sys
import tempfile
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / 'src'
BETA = ROOT / 'index_beta.html'  # 개발 중 바로 열어 보는 베타 결과물
CATALOG_FILE = SRC / 'catalog.json'
TITLE = '데코 도감'
FEEDBACK_URL = 'https://forms.gle/fq5nugGGC56oWCoC9'  # 의견 보내기 구글 폼 주소. 비어 있으면 버튼을 숨긴다
# 문의 메일 주소. 넣으면 의견 보내기에서 설문 폼과 이메일을 고른다.
# 비어 있으면 지금처럼 설문 폼이 바로 열린다.
SUPPORT_EMAIL = 'support@mybloomdeco.app'
# Cloudflare Web Analytics 토큰(대시보드 > Analytics & Logs > Web Analytics > 사이트 추가에서 받는다).
# 웹 배포본(docs/index.html)에만 들어가며, 비어 있으면 아무것도 넣지 않는다. 쿠키를 쓰지 않는다.
ANALYTICS_TOKEN = '14f18bcf3f644f60b004b5ccab84b807'
ANALYTICS_HEAD = ('<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" '
                  'data-cf-beacon=\'{"token": "%s"}\'></script>\n' % ANALYTICS_TOKEN) if ANALYTICS_TOKEN else ''
# 링크를 붙였을 때(카페·메신저 등) 나오는 미리보기. 이미지는 docs/og-image.png(1200x630)이고,
# 미리보기 주소는 절대 주소여야 해서 사이트 주소를 여기에 둔다.
SITE_URL = 'https://mybloomdeco.app/'
SITE_TITLE = '데코 도감 · 피크민 블룸 데코 수집 관리'
SITE_DESC = '피크민 블룸 데코 피크민의 수집 현황을 위치별로 정리하고, 클리어까지 남은 종류를 한눈에 확인해요.'
# 웹 배포본에만 넣는 홈 화면용 설정(아이콘 PNG는 docs/에 둔다)
WEB_HEAD = '''<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" type="image/png" href="icon-192.png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="%s">
<meta name="mobile-web-app-capable" content="yes">
<meta name="theme-color" content="#f5f2eb">
<meta name="description" content="%s">
<meta property="og:type" content="website">
<meta property="og:site_name" content="%s">
<meta property="og:title" content="%s">
<meta property="og:description" content="%s">
<meta property="og:url" content="%s">
<meta property="og:image" content="%sog-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
''' % (TITLE, SITE_DESC, TITLE, SITE_TITLE, SITE_DESC, SITE_URL, SITE_URL)
# 아이폰 홈 화면 앱을 열 때 보이는 시작 화면(세로). (가로 pt, 세로 pt, 배율)이 기기와 똑같아야 뜬다.
# 새 화면 크기의 아이폰이 나오면 여기에 더하고 node assets/launch/make.mjs로 그림을 다시 만든다.
LAUNCH_SIZES = (
    (320, 568, 2), (375, 667, 2), (414, 736, 3), (375, 812, 3), (414, 896, 2), (414, 896, 3),
    (390, 844, 3), (428, 926, 3), (393, 852, 3), (430, 932, 3), (402, 874, 3), (440, 956, 3),
    (420, 912, 3), (466, 678, 3), (669, 951, 3),
)
LAUNCH_IMAGES = ROOT / 'assets' / 'launch'
LAUNCH_HEAD = '<meta name="apple-mobile-web-app-capable" content="yes">\n' + ''.join(
    '<link rel="apple-touch-startup-image" href="assets/launch/launch-%dx%d.png" media="(device-width: %dpx) and '
    '(device-height: %dpx) and (-webkit-device-pixel-ratio: %d) and (orientation: portrait)">\n'
    % (w * r, h * r, w, h, r) for w, h, r in LAUNCH_SIZES)
MANIFEST = {
    'name': TITLE, 'short_name': TITLE, 'lang': 'ko', 'start_url': './', 'scope': './',
    'display': 'standalone', 'background_color': '#f5f2eb', 'theme_color': '#f5f2eb',
    'icons': [{'src': 'icon-%d.png' % n, 'sizes': '%dx%d' % (n, n), 'type': 'image/png'} for n in (192, 512)],
}
# 베타에서만 쓰는 로그인 서버(dev). 공개해도 되는 값만 넣는다(secret/service_role 키 금지).
# 유저용에는 아래의 운영 서버를 넣고, 관리자용에는 로그인을 넣지 않는다.
AUTH_DEV = {'url': 'https://pcfwulrsrrptokjisaxq.supabase.co',
            'key': 'sb_publishable_Fr6BvuvkMP4D7pHJg7LPnQ_KL3B4k-b',
            # 봇 차단 사이트 키. 지금은 Cloudflare의 시험용 키(항상 통과)다
            'captcha': '1x00000000000000000000AA'}
# 배포본(docs/index.html)에 들어가는 운영 서버(prod). 여기도 publishable 키만 넣는다.
AUTH_PROD = {'url': 'https://qmlrxqfldyzibjoikfdb.supabase.co',
             'key': 'sb_publishable_OWPs7o8m1f7LELHSk9x-LA_xJWNbjdC',
             # Turnstile 사이트 키(공개 값). 비밀 키는 Supabase에만 넣는다(순서는 운영서버_설정.md)
             'captcha': '0x4AAAAAAHCxFklT5h0kj4fB'}
# 사용자 통계 화면(src/ops.html)을 웹에 올릴지. 운영 서버에 05_admin.sql을 넣기 전에는 False로 둔다
OPS_PUBLISH = True
# 데코 관리 화면(설계_데코관리.md). 앱 설정의 "데코 관리" 버튼이 여는 파일 이름이다
DECO_PAGE = 'deco.html'
# 데코 관리 화면을 웹에 올릴지. 운영 서버에 06_catalog_publish.sql을 넣기 전에는 False로 둔다.
# True이면 배포본을 만들 때 게시본을 src/catalog.json에 먼저 받아 온다(python3 build.py --pull 로 따로 받을 수도 있다)
DECO_PUBLISH = True
TARGETS = {
    'docs/index.html': ('user', '', ''),
    'index_admin.html': ('admin', '_admin', '관리자'),
}
ICONS = ROOT / 'assets' / 'icons' / 'material'  # Material Symbols와 직접 그린 아이콘(출처.txt)
ICON_RE = re.compile(r'(<script id="icon-data" type="application/json">)(.*?)(</script>)', re.S)
HELP = ROOT / '도움말.md'
HELP_IMAGES = ROOT / 'assets' / 'help'  # 도움말 그림(2배율로 찍은 화면)
IMAGE_RE = re.compile(r'!\[([^\]]*)\]\((assets/help/[^)\s]+)(?:\s+"(\d+)")?\)$')
HELP_RE = re.compile(r'(<template id="help-content">)(.*?)(</template>)', re.S)
CHANGELOG = ROOT / '업데이트.md'
CHANGELOG_RE = re.compile(r'(<template id="changelog-content">)(.*?)(</template>)', re.S)
CATALOG_RE = re.compile(r'(<script id="catalog-data" type="application/json">)(.*?)(</script>)', re.S)


def read_source():
    """src/의 조각을 합쳐 베타 원문을 만든다. 조각 사이에 아무것도 끼워 넣지 않는다."""
    template = (SRC / 'template.html').read_text(encoding='utf-8')
    css = (SRC / 'css' / 'style.css').read_text(encoding='utf-8')
    scripts = sorted((SRC / 'js').glob('*.js'))
    if not scripts:
        sys.exit('src/js/에 스크립트 조각이 없어요.')
    js = ''.join(p.read_text(encoding='utf-8') for p in scripts)
    for token in ('{{CSS}}', '{{JS}}'):
        if template.count(token) != 1:
            sys.exit('src/template.html에 %s가 한 번 있어야 해요.' % token)
    return template.replace('{{CSS}}', css).replace('{{JS}}', js)


def replace_exact(text, old, new, count):
    found = text.count(old)
    if found != count:
        sys.exit('원본에서 "%s"가 %d번이어야 하는데 %d번 있어요.' % (old, count, found))
    return text.replace(old, new)


def read_catalog(path):
    data = json.loads(pathlib.Path(path).read_text(encoding='utf-8'))
    source = data.get('catalog', data)
    catalog = {k: source[k] for k in ('version', 'colors', 'goal', 'locations', 'specialGroups')}
    if 'rev' in source:  # 게시본의 판 번호. 앱이 받아 둔 게시본과 어느 쪽이 새것인지 가린다
        catalog['rev'] = source['rev']
    for section in ('locations', 'specialGroups'):
        for group in catalog[section]:
            group.pop('pinned', None)  # 사용자 고정은 개인 기록이라 기본값에 넣지 않는다
            for item in group['items']:
                item.pop('images', None)
    text = json.dumps(catalog, ensure_ascii=False, separators=(',', ':'))
    if '</' in text:
        sys.exit('구성의 이름에 "</"가 들어 있어 넣을 수 없어요.')
    return text


def icons_json():
    """assets/icons/material의 SVG를 {파일 이름: data URI}로 묶는다."""
    if not ICONS.is_dir():
        print('주의: assets/icons/material 폴더가 없어 아이콘 없이 만듭니다.')
        return '{}'
    data = {p.stem: 'data:image/svg+xml;base64,' + base64.b64encode(p.read_bytes()).decode()
            for p in sorted(ICONS.glob('*.svg'))}
    return json.dumps(data, separators=(',', ':'))


def inline(text):
    """한 줄 안의 `코드`, **굵게**, [링크](#번호-제목), [바깥 링크](https://...)를 바꾼다."""
    text = html.escape(text, quote=False)
    text = re.sub(r'`([^`]+)`', r'<code>\1</code>', text)
    text = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', text)
    text = re.sub(r'\[([^\]]+)\]\((https://[^)\s]+)\)',
                  r'<a href="\2" target="_blank" rel="noopener noreferrer">\1</a>', text)
    return re.sub(r'\[([^\]]+)\]\(#(\d+)-[^)]*\)', r'<a href="#" data-goto="\2">\1</a>', text)


def image_size(path):
    """WebP(픽셀)와 SVG(viewBox) 그림의 (가로, 세로). 못 읽으면 None."""
    if path.suffix == '.svg':
        box = re.search(r'viewBox="\s*\S+\s+\S+\s+([\d.]+)\s+([\d.]+)', path.read_text(encoding='utf-8'))
        return (float(box.group(1)), float(box.group(2))) if box else None
    data = path.read_bytes()[:30]
    if data[:4] != b'RIFF' or data[8:12] != b'WEBP':
        return None
    kind = data[12:16]
    if kind == b'VP8 ':
        return tuple(v & 0x3FFF for v in struct.unpack('<HH', data[26:30]))
    if kind == b'VP8L':
        bits = struct.unpack('<I', data[21:25])[0]
        return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    if kind == b'VP8X':
        return int.from_bytes(data[24:27], 'little') + 1, int.from_bytes(data[27:30], 'little') + 1
    return None


def figure_html(match):
    """![설명](assets/help/파일.webp "표시 너비") 한 줄을 그림과 설명으로 바꾼다."""
    caption, src, width = match.groups()
    path = ROOT / src
    if not path.is_file():
        sys.exit('도움말 그림이 없어요: %s' % src)
    pixels = image_size(path)
    if not width and pixels:
        # 화면 그림(webp)은 2배율로 찍어 절반이 화면 크기, SVG는 viewBox 크기 그대로
        width = int(pixels[0]) // 2 if path.suffix == '.webp' else int(pixels[0])
    size = ' width="%s"' % width if width else ''
    if width and pixels:  # 높이도 적어야 그림이 뜨기 전에 자리를 잡아 둔다
        size += ' height="%d"' % round(int(width) * pixels[1] / pixels[0])
    return ('<figure class="help-fig"><img src="%s" alt="%s" loading="lazy" decoding="async"%s>%s</figure>'
            % (html.escape(src), html.escape(re.sub(r'[*`]', '', caption)), size,
               '<figcaption>%s</figcaption>' % inline(caption) if caption else ''))


def help_to_html(markdown):
    """도움말.md에서 쓰는 형식(제목, 표, 목록, 안내문, 그림, 질문과 답)만 HTML로 바꾼다."""
    lines = markdown.split('\n')
    out = []
    i = 0
    chapter = 0  # 마지막으로 나온 장 번호

    def take(pattern):
        nonlocal i
        found = []
        while i < len(lines) and re.match(pattern, lines[i]):
            found.append(lines[i])
            i += 1
        return found

    while i < len(lines):
        line = lines[i]
        if not line.strip() or line == '---' or line.startswith('# '):
            i += 1
        elif line.startswith('## '):
            number = re.match(r'## (\d+)\. ', line)
            # "참고)" 장은 번호를 보이지 않지만, 마지막 장 다음 번호의 페이지가 된다
            if number:
                chapter = int(number.group(1))
            elif line.startswith('## 참고) '):
                chapter += 1
                number = True
            attr = ' id="help-%d"' % chapter if number else ' class="help-toc-title"'
            out.append('<h2%s>%s</h2>' % (attr, inline(line[3:])))
            i += 1
        elif IMAGE_RE.match(line):
            out.append(figure_html(IMAGE_RE.match(line)))
            i += 1
        elif line.startswith('참고) '):  # 목차 아래의 참고 장 링크
            out.append('<p class="help-extra">%s</p>' % inline(line))
            i += 1
        elif line.startswith('바로가기: '):  # 장 끝의 다른 페이지 링크
            links = ''.join(inline(x) for x in line[len('바로가기: '):].split(' · '))
            out.append('<nav class="help-links"><b>바로가기</b>%s</nav>' % links)
            i += 1
        elif line.startswith('### '):
            out.append('<h3>%s</h3>' % inline(line[4:]))
            i += 1
        elif line.startswith('|'):
            rows = [[c.strip() for c in r.strip('|').split('|')] for r in take(r'\|')]
            head = ''.join('<th>%s</th>' % inline(c) for c in rows[0])
            body = ''.join('<tr>%s</tr>' % ''.join('<td>%s</td>' % inline(c) for c in r) for r in rows[2:])
            out.append('<table><thead><tr>%s</tr></thead><tbody>%s</tbody></table>' % (head, body))
        elif line.startswith('> '):
            out.append('<div class="note">%s</div>' % ' '.join(inline(q[2:]) for q in take(r'> ')))
        elif re.match(r'\d+\. |- ', line):
            tag, pattern = ('ul', r'- ') if line.startswith('- ') else ('ol', r'\d+\. ')
            items = ''.join('<li>%s</li>' % inline(re.sub('^' + pattern, '', x)) for x in take(pattern))
            out.append('<%s>%s</%s>' % (tag, items, tag))
        elif line.startswith('**Q. '):
            i += 1
            answer = take(r'(?!\*\*Q\. ).+')
            out.append('<details class="faq"><summary>%s</summary><p>%s</p></details>'
                       % (inline(line.strip('*')), '<br>'.join(inline(a) for a in answer)))
        else:
            out.append('<p>%s</p>' % inline(line))
            i += 1
    return '\n'.join(out)


# 로그인하지 않아도 주소로 열리는 처리방침 페이지(Google 로그인 게시에 필요하다).
# 문구의 원본은 앱 안의 POLICY_DOC 하나다. 그 배열은 파이썬 리터럴로도 읽히게 문자열과 배열만 쓴다.
PRIVACY_PAGE = '''<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>개인정보 처리방침 · %(title)s</title>
<style>
:root{--bg:#f4f1ea;--card:#fff;--text:#2b2b28;--dim:#7a756b;--border:#e4ded0;--accent:#3a9d5b;color-scheme:light dark;}
@media (prefers-color-scheme:dark){:root{--bg:#18181a;--card:#232325;--text:#ececee;--dim:#9a9aa0;--border:#37373b;--accent:#4cbf76;}}
body{margin:0;padding:24px 16px 48px;background:var(--bg);color:var(--text);line-height:1.7;word-break:keep-all;overflow-wrap:anywhere;
  font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;}
main{max-width:720px;margin:0 auto;padding:24px 20px;background:var(--card);border:1px solid var(--border);border-radius:14px;}
h1{margin:0 0 16px;font-size:22px;}
h2{margin:24px 0 6px;font-size:15.5px;}
p,li{margin:6px 0;font-size:14px;}
ol{margin:6px 0;padding-left:20px;}
a{color:var(--accent);}
nav{max-width:720px;margin:0 auto 12px;font-size:13.5px;font-weight:700;}
</style>
</head>
<body>
<nav><a href="./">← %(title)s 열기</a></nav>
<main>
<h1>개인정보 처리방침</h1>
%(body)s
</main>
</body>
</html>
'''


def privacy_page(source):
    found = re.search(r'var POLICY_DOC = (\[\n.*?\n  \]);', source, re.S)
    if not found:
        sys.exit('원본에서 처리방침(POLICY_DOC)을 찾지 못했어요.')
    out = []
    for part in ast.literal_eval(found.group(1)):
        if part[0]:
            out.append('<h2>%s</h2>' % part[0])
        for x in part[1:]:
            out.append('<ol>%s</ol>' % ''.join('<li>%s</li>' % li for li in x) if isinstance(x, list) else '<p>%s</p>' % x)
    return PRIVACY_PAGE % {'title': TITLE, 'body': '\n'.join(out)}


def with_csp(page, url):
    """저장된 로그인이 새지 않게, 빌드 때 있던 스크립트만 실행하고 정해 둔 곳에만 연결하게 한다.
    태그에 붙은 onerror 같은 코드는 해시가 없어 실행되지 않는다. 다른 치환을 모두 끝낸 뒤에 부른다."""
    hashes = []
    for attrs, body in re.findall(r'<script([^>]*)>(.*?)</script>', page, re.S):
        if 'application/json' not in attrs and ' src=' not in attrs:
            hashes.append("'sha256-%s'" % base64.b64encode(hashlib.sha256(body.encode('utf-8')).digest()).decode())
    policy = '; '.join((
        "default-src 'none'",
        'script-src %s https://challenges.cloudflare.com https://static.cloudflareinsights.com' % ' '.join(hashes),
        "style-src 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "connect-src 'self' %s https://cloudflareinsights.com" % url,
        'frame-src https://challenges.cloudflare.com',
        "manifest-src 'self'",
        "base-uri 'none'",
        "form-action 'none'",
        "object-src 'none'"))
    return replace_exact(page, '<meta charset="utf-8">',
                         '<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="%s">' % policy, 1)


def ops_page(config, auth_key, app_page):
    page = (SRC / 'ops.html').read_text(encoding='utf-8')
    # 앱과 같은 모양: 스타일과 앱 아이콘을 앱 원본에서 가져온다
    icon = re.search(r'<img class="app-icon" src="([^"]+)"', (SRC / 'template.html').read_text(encoding='utf-8')).group(1)
    page = replace_exact(page, '/*__APP_CSS__*/', (SRC / 'css' / 'style.css').read_text(encoding='utf-8'), 1)
    page = replace_exact(page, '__ICON__', icon, 1)
    for old, new in (('__CONNECT__', config['url']),
                     ('var AUTH_CONFIG = null;', 'var AUTH_CONFIG = %s;' % json.dumps({k: config[k] for k in ('url', 'key')})),
                     ("var AUTH_KEY = 'pikminDecoAuth_v1_beta';", "var AUTH_KEY = '%s';" % auth_key),
                     ("var APP_PAGE = './index_beta.html';", "var APP_PAGE = '%s';" % app_page)):
        page = replace_exact(page, old, new, 1)
    hashed = base64.b64encode(hashlib.sha256(
        re.search(r'<script>(.*?)</script>', page, re.S).group(1).encode('utf-8')).digest()).decode()
    return replace_exact(page, "script-src 'unsafe-inline'", "script-src 'sha256-%s'" % hashed, 1)


def pull_catalog():
    """운영 서버의 최신 게시본이 src/catalog.json보다 새것이면 받아 덮어쓴다."""
    have = json.loads(CATALOG_FILE.read_text(encoding='utf-8')).get('rev', 0)
    request = urllib.request.Request(
        AUTH_PROD['url'] + '/rest/v1/rpc/get_catalog', data=json.dumps({'p_have': have}).encode(),
        headers={'apikey': AUTH_PROD['key'], 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            found = json.load(response)
    except (OSError, ValueError) as error:
        print('주의: 게시본을 확인하지 못해 지금 src/catalog.json으로 만듭니다 (%s).' % error)
        return
    if not found:
        print('게시본 확인: src/catalog.json이 최신이에요 (판 %d).' % have)
        return
    with tempfile.TemporaryDirectory() as folder:
        path = pathlib.Path(folder) / 'catalog.json'
        path.write_text(json.dumps(found['data'], ensure_ascii=False), encoding='utf-8')
        CATALOG_FILE.write_text(read_catalog(path) + '\n', encoding='utf-8')
    print('게시본 판 %d을 src/catalog.json에 받았어요.' % found['rev'])


def without_rev(source):
    """베타는 개발 서버를 쓴다. 내장 구성에 남은 판 번호(운영 게시본에서 받은 것)는 개발 서버의 번호와
    따로 매겨지므로 뺀다. 남기면 개발 게시본이 무시되고 베타의 게시가 거절될 수 있다."""
    def strip(match):
        catalog = json.loads(match.group(2))
        if 'rev' not in catalog:
            return match.group(0)
        del catalog['rev']
        return match.group(1) + json.dumps(catalog, ensure_ascii=False, separators=(',', ':')) + match.group(3)
    return CATALOG_RE.sub(strip, source)


def deco_page(app, config, auth_key, app_page, prod=None):
    """관리자처럼 편집하고 서버에 게시하는 화면. app은 베타 원문이다."""
    server = {'url': config['url'], 'key': config['key'], 'authKey': auth_key}
    connect = config['url']
    if prod:  # 베타만: 운영 게시본을 읽어 오는 버튼
        server['prod'] = {'url': prod['url'], 'key': prod['key']}
        connect += ' ' + prod['url']
    page = app
    for old, new in (
            ("var APP_MODE = 'beta';", "var APP_MODE = 'deco';"),
            ('var DECO_CONFIG = null;', 'var DECO_CONFIG = %s;' % json.dumps(server)),
            ("'pikminDecoTheme_v1_beta'", "'pikminDecoTheme_v1_deco'"),
            ('<title>%s (베타)</title>' % TITLE,
             '<title>데코 관리</title>\n<meta name="robots" content="noindex, nofollow">'),
            ('<small class="mode-tag">베타</small>', '<small class="mode-tag">관리</small>'),
            ('<a href="./">앱 열기</a>', '<a href="%s">앱 열기</a>' % app_page)):
        page = replace_exact(page, old, new, 1)
    return with_csp(page, connect)


def stamp_build(page, version_file):
    """켜 둔 화면이 새 판을 알아차리게, 내용에서 뽑은 번호를 넣고 같은 번호를 옆 파일에 적는다."""
    build = hashlib.sha256(page.encode('utf-8')).hexdigest()[:12]
    version_file.write_text(json.dumps({'build': build}) + '\n', encoding='utf-8')
    return replace_exact(page, "var BUILD_ID = '';", "var BUILD_ID = '%s';" % build, 1)


def main():
    args = [a for a in sys.argv[1:] if a not in ('--admin', '--pull')]
    admin_only = '--admin' in sys.argv[1:]
    if '--pull' in sys.argv[1:] or (DECO_PUBLISH and not admin_only):
        pull_catalog()
    source = read_source()
    if args:
        CATALOG_FILE.write_text(read_catalog(args[0]) + '\n', encoding='utf-8')
    catalog = CATALOG_FILE.read_text(encoding='utf-8').strip()
    source, found = CATALOG_RE.subn(lambda m: m.group(1) + catalog + m.group(3), source)
    if found != 1:
        sys.exit('원본에서 기본 구성 자리를 찾지 못했어요.')
    icons = icons_json()
    source, found = ICON_RE.subn(lambda m: m.group(1) + icons + m.group(3), source)
    if found != 1:
        sys.exit('원본에서 아이콘 자리를 찾지 못했어요.')
    content = '\n' + help_to_html(HELP.read_text(encoding='utf-8')) + '\n'
    source, found = HELP_RE.subn(lambda m: m.group(1) + content + m.group(3), source)
    if found != 1:
        sys.exit('원본에서 도움말 자리를 찾지 못했어요.')
    log = CHANGELOG.read_text(encoding='utf-8')
    # 맨 위 항목이 형식에 어긋나면 지난 항목이 버전이 되므로, 첫 "## " 줄을 검사한다
    latest = re.search(r'^## (.*)$', log, re.M)
    version = latest and re.fullmatch(r'(\d+\.\d+\.\d+) \(\d{4}-\d{2}-\d{2}\)', latest.group(1))
    if not version:
        sys.exit('업데이트.md 맨 위 항목은 "## 1.0.0 (2026-01-01)" 형식이어야 해요.')
    entries = '\n' + help_to_html(log) + '\n'
    source, found = CHANGELOG_RE.subn(lambda m: m.group(1) + entries + m.group(3), source)
    if found != 1:
        sys.exit('원본에서 업데이트 기록 자리를 찾지 못했어요.')
    # 의견 보내기 주소는 원본(베타)에도 넣는다. 베타도 유저용과 같은 기능이어야 한다
    for key, url in (('FEEDBACK_URL', FEEDBACK_URL), ('SUPPORT_EMAIL', SUPPORT_EMAIL)):
        line = 'var %s = %s;' % (key, json.dumps(url) if url else "''")
        source, found = re.subn(r'var %s = [^;\n]*;' % key, lambda m: line, source)
        if found != 1:
            sys.exit('원본에서 %s 자리를 찾지 못했어요.' % key)
    dev_source = without_rev(source)
    beta = replace_exact(dev_source, 'var AUTH_CONFIG = null;', 'var AUTH_CONFIG = %s;' % json.dumps(AUTH_DEV), 1)
    beta = replace_exact(beta, "var OPS_URL = '';", "var OPS_URL = 'ops.html';", 1)
    beta = replace_exact(beta, "var DECO_URL = '';", "var DECO_URL = %s;" % json.dumps(DECO_PAGE), 1)
    beta = stamp_build(beta, ROOT / 'version_beta.json')
    BETA.write_text(with_csp(beta, AUTH_DEV['url']), encoding='utf-8')
    print('만듦:', BETA.name)
    (ROOT / 'privacy.html').write_text(privacy_page(source), encoding='utf-8')  # 베타에서 열어 보는 용도
    (ROOT / 'ops.html').write_text(ops_page(AUTH_DEV, 'pikminDecoAuth_v1_beta', './index_beta.html'), encoding='utf-8')
    (ROOT / DECO_PAGE).write_text(
        deco_page(dev_source, AUTH_DEV, 'pikminDecoAuth_v1_beta', './index_beta.html', prod=AUTH_PROD), encoding='utf-8')
    for name, (mode, suffix, label) in TARGETS.items():
        if admin_only and mode != 'admin':
            continue
        out = replace_exact(source, "var APP_MODE = 'beta';", "var APP_MODE = '%s';" % mode, 1)
        out = replace_exact(out, "var APP_VERSION = 'dev';",
                            "var APP_VERSION = '%s';" % version.group(1), 1)
        out = replace_exact(out, "'pikminDecoTheme_v1_beta'", "'pikminDecoTheme_v1%s'" % suffix, 1)
        # 브라우저 탭 제목과 화면 제목 아래의 작은 표시(유저용은 표시 없음)
        title = '%s (%s)' % (TITLE, label) if label else TITLE
        tag = '<small class="mode-tag">%s</small>' % label if label else ''
        out = replace_exact(out, '<title>%s (베타)</title>' % TITLE, '<title>%s</title>' % title, 1)
        out = replace_exact(out, '<small class="mode-tag">베타</small>', tag, 1)
        path = ROOT / name
        path.parent.mkdir(exist_ok=True)
        if mode == 'user':
            out = replace_exact(out, 'var AUTH_CONFIG = null;', 'var AUTH_CONFIG = %s;' % json.dumps(AUTH_PROD), 1)
            if DECO_PUBLISH:
                out = replace_exact(out, "var DECO_URL = '';", "var DECO_URL = %s;" % json.dumps(DECO_PAGE), 1)
            if OPS_PUBLISH:  # 화면을 올리지 않는 배포에는 버튼도 없다
                out = replace_exact(out, "var OPS_URL = '';", "var OPS_URL = 'ops.html';", 1)
            out = replace_exact(out, '</head>', WEB_HEAD + LAUNCH_HEAD + ANALYTICS_HEAD + '</head>', 1)
            (path.parent / 'manifest.webmanifest').write_text(
                json.dumps(MANIFEST, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
            (path.parent / '.nojekyll').touch()
            (path.parent / 'privacy.html').write_text(privacy_page(source), encoding='utf-8')
            if DECO_PUBLISH:
                (path.parent / DECO_PAGE).write_text(
                    deco_page(source, AUTH_PROD, 'pikminDecoAuth_v1', './'), encoding='utf-8')
            if OPS_PUBLISH:
                (path.parent / 'ops.html').write_text(ops_page(AUTH_PROD, 'pikminDecoAuth_v1', './'), encoding='utf-8')
            # 도움말 그림은 배포본 옆에도 같은 경로로 둔다
            target = path.parent / 'assets' / 'help'
            if target.exists():
                shutil.rmtree(target)
            if HELP_IMAGES.is_dir():
                shutil.copytree(HELP_IMAGES, target, ignore=shutil.ignore_patterns('.*'))
            launch = path.parent / 'assets' / 'launch'
            if launch.exists():
                shutil.rmtree(launch)
            shutil.copytree(LAUNCH_IMAGES, launch, ignore=shutil.ignore_patterns('.*', '*.mjs'))
        if mode == 'user':
            out = stamp_build(out, path.parent / 'version.json')
            out = with_csp(out, AUTH_PROD['url'])
        path.write_text(out, encoding='utf-8')
        print('만듦:', name)


if __name__ == '__main__':
    main()
