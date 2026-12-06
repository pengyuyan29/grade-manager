'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');

// Only self-generated fixtures are accepted. No live data or server is needed.
test('隔离恢复：数据库快照、配套附件、文件内容与答题卡归属', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'grades-recovery-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const live = path.join(root, 'instance');
  const backup = path.join(root, 'offline-copy');
  process.env.DATA_DIR = live;
  const store = require('../lib/store');
  const access = require('../lib/paper-access');
  const { IMAGES_DIR } = require('../lib/papers');
  assert.equal(store.DATA_DIR, live);
  const cls = store.insert('classes', { name: '演练班' });
  const users = ['甲', '乙'].map(name => {
    const st = store.insert('students', { name, class_id: cls.id });
    return store.insert('users', { username: 'fixture-' + st.id, role: 'student', student_id: st.id });
  });
  const exam = store.insert('exams', { name: '模拟考试', class_ids: [cls.id], subjects: { sx: { name: '数学', full: 100 } } });
  const blank = 'sx_blank_1.png', answer = 'sx_answer_1.png';
  const paper = store.insert('papers', { exam_id: exam.id, class_id: cls.id,
    images: { blank: { sx: [blank] }, answer: { sx: [answer] } }, image_owners: { [answer]: users[0].student_id } });
  store.insert('scores', { student_id: users[0].student_id, exam_id: exam.id, subs: { sx: { s: 0 } } });
  store.insert('paper_answers', { student_id: users[0].student_id, paper_id: paper.id, total: 0 });
  store.insert('sessions', { user_id: users[0].id, token: 'fixture-session' });
  store.saveSync();
  const original = JSON.parse(fs.readFileSync(store.DB_FILE, 'utf8'));
  const imageDir = path.join(IMAGES_DIR, String(paper.id));
  fs.mkdirSync(imageDir, { recursive: true });
  // Distinct bytes make swapped attachments detectable as well as missing ones.
  for (const name of [blank, answer]) fs.writeFileSync(path.join(imageDir, name), Buffer.from('fixture:' + name));
  const digest = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const hashes = new Map([blank, answer].map(name => [name, digest(path.join(imageDir, name))]));
  const snap = store.snapshot('manual');
  assert.ok(snap, '创建数据库快照');
  fs.mkdirSync(backup);
  fs.copyFileSync(path.join(store.BACKUP_DIR, snap.name), path.join(backup, snap.name));
  fs.cpSync(IMAGES_DIR, path.join(backup, 'papers'), { recursive: true });

  // Recreate the instance in an empty directory, discarding the in-memory DB too.
  fs.renameSync(live, path.join(root, 'original-offline'));
  assert.equal(store.load().users.length, 0);
  fs.mkdirSync(store.BACKUP_DIR);
  fs.copyFileSync(path.join(backup, snap.name), path.join(store.BACKUP_DIR, snap.name));
  const restored = store.restoreFromSnapshot(snap.name);
  assert.ok(store.readBackup(restored.guard));
  assert.deepEqual(store.load(), { ...original, sessions: [] });
  const current = store.get('papers', paper.id);
  function checkAttachments() {
    const refs = Object.values(current.images).flatMap(bySubject => Object.values(bySubject).flat());
    assert.deepEqual(refs.slice().sort(), [...hashes.keys()].sort());
    for (const name of refs) assert.equal(digest(path.join(imageDir, name)), hashes.get(name), name);
  }
  assert.throws(checkAttachments, { code: 'ENOENT' });
  fs.cpSync(path.join(backup, 'papers'), IMAGES_DIR, { recursive: true });
  checkAttachments();
  const [owner, peer] = users.map(u => store.get('users', u.id));
  assert.equal(access.canImage(owner, current, answer), true);
  assert.equal(access.canImage(peer, current, answer), false);
  assert.equal(access.canImage(peer, current, blank), true);
});
