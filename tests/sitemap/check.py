"""Check the real Next production server from tests/seo/run.sh using stdlib only."""
import json
from http.client import HTTPConnection
from xml.etree import ElementTree as ET

SITE = 'https://sismosmx.app'
FIXED = ['', '/sismos', '/sismos/hoy', '/sismos/estadisticas', '/alerta-sismica', '/acerca-de', '/legal']
NS = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
COOKIE = '; '.join(f'c{i}=' + 'Q' * 1800 for i in range(7))[:12288]
CACHE = 'public, max-age=0, s-maxage=60'


def read(port, path, method='GET', headers=None):
    conn = HTTPConnection('127.0.0.1', port, timeout=10)
    try:
        conn.request(method, path, headers=headers or {})
        r = conn.getresponse()
        return r.status, {k.lower(): v for k, v in r.getheaders()}, r.read().decode()
    finally:
        conn.close()


def control(mode):
    status, _, data = read(46223, '/_fixture/catalog?mode=' + mode)
    stats = json.loads(data)
    assert status == 200 and stats['invalid'] == 0
    return stats['reads']


def request(mode, expected=200, retry=None, method='GET'):
    before = control(mode)
    status, headers, body = read(46224, '/sitemap.xml', method, {'Cookie': COOKIE})
    assert control(mode) == before + 1, mode
    assert status == expected, (mode, status)
    assert headers.get('retry-after') == retry, mode
    assert 'x-robots-tag' not in headers
    assert not any(v in body + str(headers) for v in ('fixture-only', 'private-marker', 'Q' * 40,
                                                       'x-catalog-render', 'x-middleware-request-'))
    if method == 'HEAD':
        assert body == ''
    if status == 503:
        assert headers['cache-control'] == 'private, no-store'
        assert headers['content-type'].startswith('text/plain')
        if method == 'GET':
            assert 'temporalmente' in body and '<urlset' not in body
    else:
        assert headers['cache-control'] == CACHE
        assert headers['content-type'].startswith('application/xml')
    print('PASS', method, mode, status, retry, headers['cache-control'])
    return body


def check_xml(mode, detail_ids):
    body = request(mode)
    root = ET.fromstring(body)
    assert root.tag == NS + 'urlset'
    entries = root.findall(NS + 'url')
    paths = FIXED + ['/sismos/' + token for token in detail_ids]
    assert [e.findtext(NS + 'loc') for e in entries] == [SITE + p for p in paths]
    modified = [e.findtext(NS + 'lastmod') for e in entries]
    newest = '2026-10-21T06:00:00.000Z' if mode in ('empty', 'emptyPage') else '2026-12-26T05:55:00.000Z'
    assert modified[:4] == [newest] * 4
    assert modified[4:7] == ['2026-10-21T06:00:00.000Z', '2026-03-11T06:29:52.000Z', '2023-12-13T04:36:28.000Z']
    if detail_ids:
        assert modified[-1] == '2026-12-25T05:52:00.123Z'
    assert [e.findtext(NS + 'priority') for e in entries] == [
        '1', '0.9', '0.95', '0.6', '0.7', '0.5', '0.3'] + ['0.8'] * len(detail_ids)
    assert [e.findtext(NS + 'changefreq') for e in entries] == [
        'hourly', 'hourly', 'hourly', 'daily', 'monthly', 'monthly', 'yearly'] + ['weekly'] * len(detail_ids)
    return body


status, _, robots = read(46224, '/robots.txt')
assert status == 200 and 'Sitemap: ' + SITE + '/sitemap.xml' in robots
assert control('cold') == 0, 'fixture build must not read the sitemap catalog'
assert check_xml('cold', ['cold-1']) == check_xml('cold', ['cold-1'])
check_xml('long', [str(i).zfill(3).ljust(120, 'a') for i in range(50)])
check_xml('fallback', ['2'])
check_xml('special', ['A-B-Z'])
for name in ('below', 'empty', 'emptyPage'):
    check_xml(name, [])
for name in ('gateway', 'wrongMiss', 'ambiguous', 'errorEnvelope', 'maskedError', 'bareEmpty', 'missingRows',
             'wrongPage', 'wrongLimit', 'wrongTotal', 'missingNext', 'wrongNext', 'badDate',
             'badMagnitude', 'badCoords', 'duplicate', 'missingId', 'wrongType', 'invalidRetry',
             'badJson', 'redirect', 'disconnect', 'timeout'):
    request(name, 503, '2')
request('outage', 503, '7', 'HEAD')
request('dateRetry', 503, 'Wed, 21 Oct 2037 07:28:00 GMT')
request('rate', 503, '7')
request('outage', 503, '7')
check_xml('recovery', ['recovery-1'])
