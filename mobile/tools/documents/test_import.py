"""Проверки переноса пакета документов: python3 tools/documents/test_import.py (из каталога mobile)."""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
TOOL = os.path.join(HERE, 'import.py')
PDF = b'%PDF-1.4 invented'


def sha(data):
    return hashlib.sha256(data).hexdigest()


class Case(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = self.tmp.name
        self.pack = os.path.join(self.root, 'pack')
        self.assets = os.path.join(self.root, 'app', 'assets', 'documents')
        self.module = os.path.join(self.root, 'app', 'src', 'documents', 'generated', 'pack.ts')
        self.corrections = {
            'featured': ['alpha'],
            'corrections': [{'situation': 'alpha', 'field': 'notes', 'match': 'Старая строка', 'replace': [{'text': 'Новая строка', 'validUntil': '2026-12-31', 'source': 'приказ № 1'}]}],
            'links': {'reg-a': {'url': 'https://vsuet.ru/a.pdf', 'sizeBytes': 100}, 'sch-all': {'url': 'https://vsuet.ru/g.pdf', 'sizeBytes': 5000}},
            'combined': [{'id': 'sch-all', 'type': 'schedule', 'title': 'График', 'replaces': ['sch-1', 'sch-2']}],
        }
        self.documents = [self.document('form-a', 'form', 'files/forms/a.pdf'), self.document('sample-a', 'sample', 'files/samples/s.pdf'),
                          self.document('ref-a', 'reference', 'files/reference/r.pdf'), self.document('reg-a', 'regulation', 'files/regulations/g.pdf'),
                          self.document('sch-1', 'schedule', 'files/schedules/1.pdf'), self.document('sch-2', 'schedule', 'files/schedules/2.pdf')]

    def tearDown(self):
        self.tmp.cleanup()

    def document(self, doc_id, kind, path):
        return {'id': doc_id, 'type': kind, 'title': doc_id, 'file': path, 'sizeBytes': len(PDF), 'sha256': sha(PDF)}

    def run_tool(self, as_zip=False):
        manifest = {
            'schemaVersion': 1, 'contentVersion': '2026-11-28.2', 'categories': [{'id': 'c', 'title': 'Раздел', 'order': 1}],
            'situations': [{'id': 'alpha', 'summary': 'Описание', 'notes': ['Первая', 'Старая строка', 'Последняя'], 'deadlines': [], 'steps': ['Шаг один', 'Шаг два'], 'attachments': [],
                            'formIds': ['form-a'], 'relatedDocumentIds': ['sch-1', 'sample-a', 'sch-2'], 'regulationId': 'sch-1'}],
            'documents': self.documents, 'materialAid': {'rows': [{'category': 'II', 'who': 'Трудное положение', 'documents': ['Справка']},
                                                                  {'category': 'III', 'who': 'Трудное положение', 'documents': ['Справка']}]},
        }
        raw = json.dumps(manifest, ensure_ascii=False).encode()
        files = {'manifest.json': raw, 'version.json': json.dumps({'schemaVersion': 1, 'manifestSha256': sha(raw)}).encode()}
        for d in self.documents:
            files[d['file']] = PDF
        source = os.path.join(self.root, 'pack.zip') if as_zip else self.pack
        if as_zip:
            with zipfile.ZipFile(source, 'w') as z:
                for name, data in files.items():
                    z.writestr('vguit-docs/' + name, data)
        else:
            for name, data in files.items():
                path = os.path.normpath(os.path.join(self.pack, name))
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, 'wb') as f:
                    f.write(data)
        corrections = os.path.join(self.root, 'corrections.json')
        with open(corrections, 'w', encoding='utf-8') as f:
            json.dump(self.corrections, f, ensure_ascii=False)
        return subprocess.run([sys.executable, '-I', TOOL, source, '--corrections', corrections, '--assets', self.assets, '--module', self.module], capture_output=True, text=True)

    def data(self):
        with open(self.module, encoding='utf-8') as f:
            text = f.read()
        start = text.index('PACK_DATA: unknown = ') + len('PACK_DATA: unknown = ')
        return json.JSONDecoder().raw_decode(text[start:])[0], text

    def refused(self, result, word):
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn(word, result.stderr)
        self.assertFalse(os.path.exists(self.module))
        self.assertFalse(os.path.exists(self.assets))

    def test_copies_only_files_kept_inside_the_app(self):
        for as_zip in (False, True):
            result = self.run_tool(as_zip)
            self.assertEqual(result.returncode, 0, result.stderr)
            found = sorted(os.path.relpath(os.path.join(d, f), self.assets) for d, _, names in os.walk(self.assets) for f in names)
            self.assertEqual(found, ['files/forms/a.pdf', 'files/reference/r.pdf', 'files/samples/s.pdf'])
            _, text = self.data()
            self.assertIn("'files/forms/a.pdf': require('../../../assets/documents/files/forms/a.pdf')", text)
            self.assertNotIn('regulations/g.pdf\': require', text)

    def test_correction_replaces_one_line_and_keeps_the_rest(self):
        self.assertEqual(self.run_tool().returncode, 0)
        data, _ = self.data()
        self.assertEqual(data['situations'][0]['notes'], ['Первая', {'text': 'Новая строка', 'validUntil': '2026-12-31', 'source': 'приказ № 1'}, 'Последняя'])
        self.assertEqual((data['verified'], data['featured'], len(data['documents'])), ('2026-11-28', ['alpha'], 5))

    def test_summary_correction(self):
        self.corrections['corrections'] = [{'situation': 'alpha', 'field': 'summary', 'match': 'Описание', 'replace': 'Уточнённое'}]
        self.assertEqual(self.run_tool().returncode, 0)
        self.assertEqual(self.data()[0]['situations'][0]['summary'], 'Уточнённое')

    def test_changed_line_stops_the_import(self):
        self.corrections['corrections'][0]['match'] = 'Строка, которой в пакете уже нет'
        self.refused(self.run_tool(), 'alpha')

    def test_unknown_situation_or_featured_stops_the_import(self):
        self.corrections['corrections'][0]['situation'] = 'beta'
        self.refused(self.run_tool(), 'beta')
        self.corrections['corrections'] = []
        self.corrections['featured'] = ['gamma']
        self.refused(self.run_tool(), 'gamma')

    def test_damaged_file_stops_the_import(self):
        self.documents[0]['sha256'] = sha(b'other')
        self.refused(self.run_tool(), 'a.pdf')

    def test_document_note_is_rewritten_or_removed(self):
        self.documents[0]['note'] = 'Служебная пометка'
        self.documents[1]['note'] = 'Ещё одна'
        self.only({'document': 'form-a', 'match': 'Служебная пометка', 'replace': 'Уточните в деканате'},
                  {'document': 'sample-a', 'match': 'Ещё одна', 'replace': None})
        result = self.run_tool()
        self.assertEqual(result.returncode, 0, result.stderr)
        documents = {d['id']: d for d in self.data()[0]['documents']}
        self.assertEqual(documents['form-a']['note'], 'Уточните в деканате')
        self.assertNotIn('note', documents['sample-a'])

    def test_changed_document_note_stops_the_import(self):
        self.documents[0]['note'] = 'Новая пометка пакета'
        self.only({'document': 'form-a', 'match': 'Прежняя пометка', 'replace': None})
        self.refused(self.run_tool(), 'form-a')

    def test_note_for_unknown_document_stops_the_import(self):
        self.only({'document': 'form-b', 'match': 'Пометка', 'replace': None})
        self.refused(self.run_tool(), 'form-b')

    def only(self, *corrections):
        self.corrections['corrections'] = list(corrections)
        return self.run_tool()

    def test_steps_and_attachments_can_be_replaced_with_several_lines(self):
        result = self.only({'situation': 'alpha', 'field': 'steps', 'match': 'Шаг один', 'replace': ['Шаг один', 'Шаг между']})
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.data()[0]['situations'][0]['steps'], ['Шаг один', 'Шаг между', 'Шаг два'])

    def test_lines_can_be_added_at_the_end(self):
        result = self.only({'situation': 'alpha', 'field': 'deadlines', 'add': ['До пятницы', {'text': 'И ещё', 'source': 'приказ'}]},
                           {'situation': 'alpha', 'field': 'attachments', 'add': ['Копия']})
        self.assertEqual(result.returncode, 0, result.stderr)
        situation = self.data()[0]['situations'][0]
        self.assertEqual((situation['deadlines'], situation['attachments']), (['До пятницы', {'text': 'И ещё', 'source': 'приказ'}], ['Копия']))

    def test_line_already_in_the_pack_stops_the_import(self):
        self.refused(self.only({'situation': 'alpha', 'field': 'notes', 'add': ['Первая']}), 'alpha')

    def test_wrong_field_or_object_in_steps_stops_the_import(self):
        self.refused(self.only({'situation': 'alpha', 'field': 'title', 'add': ['x']}), 'alpha')
        self.refused(self.only({'situation': 'alpha', 'field': 'steps', 'add': [{'text': 'x'}]}), 'alpha')

    def test_aid_row_is_found_by_category_and_wording(self):
        row = {'category': 'III', 'who': 'Трудное положение'}
        result = self.only({'aid': row, 'match': 'Справка', 'replace': ['Ходатайство']}, {'aid': row, 'first': ['По вашему случаю:']})
        self.assertEqual(result.returncode, 0, result.stderr)
        rows = self.data()[0]['materialAid']['rows']
        self.assertEqual([r['documents'] for r in rows], [['Справка'], ['По вашему случаю:', 'Ходатайство']])

    def test_unknown_aid_row_or_document_stops_the_import(self):
        self.refused(self.only({'aid': {'category': 'I', 'who': 'Трудное положение'}, 'first': ['x']}), 'Трудное положение')
        self.refused(self.only({'aid': {'category': 'II', 'who': 'Трудное положение'}, 'match': 'Нет такой', 'replace': ['x']}), 'Трудное положение')

    def test_long_documents_get_the_site_address_and_size(self):
        self.assertEqual(self.run_tool().returncode, 0)
        documents = {d['id']: d for d in self.data()[0]['documents']}
        self.assertEqual((documents['reg-a']['url'], documents['reg-a']['sizeBytes']), ('https://vsuet.ru/a.pdf', 100))
        self.assertNotIn('url', documents['form-a'])

    def test_combined_document_replaces_its_parts_and_references(self):
        self.assertEqual(self.run_tool().returncode, 0)
        data, _ = self.data()
        documents = {d['id']: d for d in data['documents']}
        self.assertEqual(sorted(documents), ['form-a', 'ref-a', 'reg-a', 'sample-a', 'sch-all'])
        self.assertEqual((documents['sch-all']['title'], documents['sch-all']['url'], documents['sch-all']['sizeBytes'], documents['sch-all']['file']), ('График', 'https://vsuet.ru/g.pdf', 5000, ''))
        situation = data['situations'][0]
        self.assertEqual((situation['relatedDocumentIds'], situation['regulationId']), (['sch-all', 'sample-a'], 'sch-all'))

    def test_long_document_without_an_address_stops_the_import(self):
        del self.corrections['links']['reg-a']
        self.refused(self.run_tool(), 'reg-a')

    def test_address_outside_the_university_site_stops_the_import(self):
        for url in ('http://vsuet.ru/a.pdf', 'https://vsuet.ru.example.com/a.pdf', 'https://example.com/a.pdf'):
            self.corrections['links']['reg-a']['url'] = url
            self.refused(self.run_tool(), 'reg-a')

    def test_address_or_combination_for_an_unknown_document_stops_the_import(self):
        self.corrections['links']['reg-b'] = {'url': 'https://vsuet.ru/b.pdf', 'sizeBytes': 1}
        self.refused(self.run_tool(), 'reg-b')
        del self.corrections['links']['reg-b']
        self.corrections['combined'][0]['replaces'].append('sch-9')
        self.refused(self.run_tool(), 'sch-9')

    def test_path_outside_the_pack_stops_the_import(self):
        self.documents[0]['file'] = 'files/../../escape.pdf'
        self.refused(self.run_tool(), 'escape.pdf')


if __name__ == '__main__':
    unittest.main()
