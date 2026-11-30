"""Переносит пакет документов вуза в приложение: проверяет хэши, накладывает наши поправки, копирует файлы, которые лежат внутри
приложения, дописывает остальным адрес на сайте вуза и собирает модуль с данными. Всё, что он пишет, не входит в git.

    python3 tools/documents/import.py <пакет.zip или папка> [--corrections F] [--assets DIR] [--module F]

Пока хоть одна проверка не прошла, ничего не записывается.
"""
import argparse
import hashlib
import json
import os
import shutil
import sys
import tempfile
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(os.path.dirname(HERE))
# эти документы лежат внутри приложения; положения, приказы и графики скачиваются с сайта вуза
BUNDLED = ('form', 'reference', 'sample')
LONG = ('regulation', 'order', 'schedule')
SITE = 'https://vsuet.ru/'
LINE_FIELDS = ('steps', 'attachments', 'notes', 'deadlines')


class Refused(Exception):
    pass


def inside(root, relative):
    """Путь файла пакета: только относительный и внутри пакета."""
    path = os.path.realpath(os.path.join(root, relative))
    if os.path.isabs(relative) or '..' in relative.split('/') or not path.startswith(os.path.realpath(root) + os.sep):
        raise Refused(f'Недопустимый путь в пакете: {relative}')
    return path


def digest(path):
    with open(path, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


def unpack(archive, target):
    with zipfile.ZipFile(archive) as z:
        for name in z.namelist():
            inside(target, name.rstrip('/'))
        z.extractall(target)


def find_root(folder):
    for current, _, names in os.walk(folder):
        if 'manifest.json' in names:
            return current
    raise Refused('В пакете нет manifest.json')


def load(root):
    manifest_path = os.path.join(root, 'manifest.json')
    with open(os.path.join(root, 'version.json'), encoding='utf-8') as f:
        version = json.load(f)
    if digest(manifest_path) != version['manifestSha256']:
        raise Refused('manifest.json не совпадает с version.json')
    with open(manifest_path, encoding='utf-8') as f:
        manifest = json.load(f)
    if manifest.get('schemaVersion') != 1:
        raise Refused(f'Незнакомая версия формата пакета: {manifest.get("schemaVersion")}')
    return manifest


def text_of(line):
    return line if isinstance(line, str) else line['text']


def check_lines(field, lines, where):
    """Строкой с источником и сроком могут быть только сроки и важное."""
    for line in lines:
        objects = field in ('notes', 'deadlines') and isinstance(line, dict) and isinstance(line.get('text'), str)
        if not isinstance(line, str) and not objects:
            raise Refused(f'{where}: в поле {field} нельзя вставить {line!r}')


def correct_aid(manifest, c):
    """Строка матпомощи находится по категории и формулировке: одна формулировка бывает в разных категориях."""
    key = c['aid']
    where = f'Матпомощь, категория {key["category"]}, «{key["who"]}»'
    rows = [r for r in manifest['materialAid']['rows'] if r['category'] == key['category'] and r['who'] == key['who']]
    if len(rows) != 1:
        raise Refused(f'{where}: строки нет или их несколько (пакет изменился?)')
    documents = rows[0]['documents']
    if 'first' in c:
        check_lines('documents', c['first'], where)
        if any(line in documents for line in c['first']):
            raise Refused(f'{where}: добавляемая строка в пакете уже есть')
        documents[:0] = c['first']
    elif c.get('match') in documents:
        check_lines('documents', c['replace'], where)
        at = documents.index(c['match'])
        documents[at:at + 1] = c['replace']
    else:
        raise Refused(f'{where}: исправляемой строки в пакете нет (пакет изменился?):\n  {c.get("match")}')


def correct_situation(situations, c):
    situation = situations.get(c['situation'])
    if situation is None:
        raise Refused(f'Поправка для ситуации «{c["situation"]}», которой в пакете нет')
    field = c['field']
    where = f'Ситуация «{c["situation"]}», поле {field}'
    if 'add' in c:
        if field not in LINE_FIELDS:
            raise Refused(f'{where}: добавлять строки можно только в {", ".join(LINE_FIELDS)}')
        check_lines(field, c['add'], where)
        present = {text_of(line) for line in situation[field]}
        if any(text_of(line) in present for line in c['add']):
            raise Refused(f'{where}: добавляемая строка в пакете уже есть (пакет изменился?)')
        situation[field] = situation[field] + c['add']
    elif field == 'summary' and situation[field] == c['match']:
        situation[field] = c['replace']
    elif field in LINE_FIELDS and c['match'] in situation[field]:
        check_lines(field, c['replace'], where)
        at = situation[field].index(c['match'])
        situation[field][at:at + 1] = c['replace']
    else:
        raise Refused(f'{where}: исправляемой строки в пакете нет (пакет изменился?):\n  {c.get("match")}')


def correct_note(manifest, c):
    """Пометка у документа: заменить на понятную студенту или убрать (`replace`: null)."""
    found = [d for d in manifest['documents'] if d['id'] == c['document']]
    if not found or found[0].get('note') != c['match']:
        raise Refused(f'Пометки документа «{c["document"]}» в пакете нет (пакет изменился?):\n  {c["match"]}')
    if c['replace'] is None:
        del found[0]['note']
    else:
        found[0]['note'] = c['replace']


def correct(manifest, corrections):
    situations = {s['id']: s for s in manifest['situations']}
    for c in corrections.get('corrections', []):
        if 'document' in c:
            correct_note(manifest, c)
        elif 'aid' in c:
            correct_aid(manifest, c)
        else:
            correct_situation(situations, c)
    featured = corrections.get('featured', [])
    for situation_id in featured:
        if situation_id not in situations:
            raise Refused(f'В «Частом» указана ситуация «{situation_id}», которой в пакете нет')
    manifest['verified'] = manifest['contentVersion'][:10]
    manifest['featured'] = featured


def link_long(manifest, corrections):
    """Длинные документы приложение берёт с сайта вуза: им нужны адрес и размер. `combined` заменяет части одним файлом сайта."""
    present = {d['id'] for d in manifest['documents']}
    replaced = {}
    for c in corrections.get('combined', []):
        for old in c['replaces']:
            if old not in present:
                raise Refused(f'Объединяется документ «{old}», которого в пакете нет')
            replaced[old] = c
    documents = []
    for d in manifest['documents']:
        c = replaced.get(d['id'])
        if c is None:
            documents.append(d)
        elif all(x['id'] != c['id'] for x in documents):
            documents.append({'id': c['id'], 'type': c['type'], 'title': c['title'], 'file': ''})
    manifest['documents'] = documents

    links = corrections.get('links', {})
    known = {d['id'] for d in documents}
    for link_id in links:
        if link_id not in known:
            raise Refused(f'Адрес для документа «{link_id}», которого в пакете нет')
    for d in documents:
        if d['type'] not in LONG:
            continue
        link = links.get(d['id'])
        if link is None:
            raise Refused(f'Нет адреса на сайте вуза для документа «{d["id"]}»')
        if not link['url'].startswith(SITE) or link['sizeBytes'] <= 0:
            raise Refused(f'Документ «{d["id"]}»: нужен адрес вида {SITE}… и размер файла')
        d['url'] = link['url']
        d['sizeBytes'] = link['sizeBytes']

    def moved(ids):
        result = []
        for old in ids:
            new = replaced[old]['id'] if old in replaced else old
            if new not in result:
                result.append(new)
        return result

    for s in manifest['situations']:
        s['formIds'] = moved(s.get('formIds', []))
        s['relatedDocumentIds'] = moved(s.get('relatedDocumentIds', []))
        if s.get('regulationId') in replaced:
            s['regulationId'] = replaced[s['regulationId']]['id']


def module_text(manifest, bundled, assets, module):
    base = os.path.relpath(assets, os.path.dirname(module)).replace(os.sep, '/')
    base = base if base.startswith('.') else './' + base
    lines = [
        f'// Собрано tools/documents/import.py из пакета {manifest["contentVersion"]}. Не редактировать и не добавлять в git.',
        'export const PACK_DATA: unknown = ' + json.dumps(manifest, ensure_ascii=False, indent=1) + ';',
        '',
        'export const PACK_FILES: Record<string, number> = {',
        *[f"  '{d['file']}': require('{base}/{d['file']}')," for d in bundled],
        '};',
        '',
    ]
    return '\n'.join(lines)


def run(arguments):
    with tempfile.TemporaryDirectory() as scratch:
        source = arguments.pack
        if zipfile.is_zipfile(source):
            unpack(source, scratch)
            source = scratch
        root = find_root(source)
        manifest = load(root)
        bundled = [d for d in manifest['documents'] if d['type'] in BUNDLED]
        sources = []
        for d in bundled:
            path = inside(root, d['file'])
            if not os.path.isfile(path) or digest(path) != d['sha256']:
                raise Refused(f'Файл повреждён или отсутствует: {d["file"]}')
            if "'" in d['file'] or '\\' in d['file']:
                raise Refused(f'Недопустимое имя файла: {d["file"]}')
            sources.append(path)
        with open(arguments.corrections, encoding='utf-8') as f:
            corrections = json.load(f)
        correct(manifest, corrections)
        link_long(manifest, corrections)

        # все проверки пройдены: заменяем прежние файлы целиком
        shutil.rmtree(os.path.join(arguments.assets, 'files'), ignore_errors=True)
        for d, path in zip(bundled, sources):
            target = os.path.join(arguments.assets, d['file'])
            os.makedirs(os.path.dirname(target), exist_ok=True)
            shutil.copyfile(path, target)
        os.makedirs(os.path.dirname(arguments.module), exist_ok=True)
        with open(arguments.module, 'w', encoding='utf-8') as f:
            f.write(module_text(manifest, bundled, arguments.assets, arguments.module))
    size = sum(d['sizeBytes'] for d in bundled) / 1e6
    print(f'Пакет {manifest["contentVersion"]}: ситуаций {len(manifest["situations"])}, внутри приложения файлов {len(bundled)} ({size:.1f} МБ)')


def main():
    parser = argparse.ArgumentParser(description='Перенос пакета документов в приложение')
    parser.add_argument('pack')
    parser.add_argument('--corrections', default=os.path.join(HERE, 'corrections.json'))
    parser.add_argument('--assets', default=os.path.join(APP, 'assets', 'documents'))
    parser.add_argument('--module', default=os.path.join(APP, 'src', 'documents', 'generated', 'pack.ts'))
    try:
        run(parser.parse_args())
    except Refused as error:
        print(error, file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    main()
