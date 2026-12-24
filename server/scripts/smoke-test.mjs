/**
 * M1 smoke test (docs/02 §4.1 acceptance criteria).
 * Walks the full chain: register → create circle → join by invite code →
 * chat → like → album upload → comment → comment like → star → pin →
 * edit/recall → permission checks.
 *
 * Usage: node server/scripts/smoke-test.mjs [baseUrl]
 * Requires the server to be running and the schema pushed.
 */
const BASE = process.argv[2] ?? 'http://localhost:3000';

let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  ✅ ${name}`);
  } else {
    failed += 1;
    console.error(`  ❌ ${name} ${detail}`);
  }
}

async function request(path, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  if (options.body !== undefined && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(`${BASE}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body:
      options.body instanceof FormData
        ? options.body
        : options.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
  });
  const data = await response.json().catch(() => null);
  return { status: response.status, data };
}

async function login(phone, nickname) {
  await request('/api/auth/code', { method: 'POST', body: { phone } });
  const { status, data } = await request('/api/auth/login', {
    method: 'POST',
    body: { phone, code: '123456', nickname },
  });
  if (status !== 200) throw new Error(`login failed for ${phone}`);
  return data;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

async function main() {
  console.log(`\n约聚 M1 smoke test → ${BASE}\n`);

  // 1. Registration & login (fixed dev code 123456).
  const userA = await login('13800000001', '阿华');
  const userB = await login('13800000002', '小张');
  const userC = await login('13800000003', '圈外人');
  check('用户 A/B/C 注册登录', Boolean(userA.token && userB.token && userC.token));

  // 2. Create circle + join by invite code.
  const created = await request('/api/circles', {
    method: 'POST',
    body: { name: '周末球局' },
    headers: auth(userA.token),
  });
  check(
    '建圈成功并生成 6 位邀请码',
    created.status === 201 && /^[0-9A-Z]{6}$/.test(created.data.inviteCode),
    created.data?.inviteCode,
  );
  const circle = created.data;

  const joined = await request('/api/circles/join', {
    method: 'POST',
    body: { inviteCode: circle.inviteCode },
    headers: auth(userB.token),
  });
  check('B 持码直接入圈（无审批）', joined.status === 200 && joined.data.id === circle.id);

  // 3. Agent welcome message appeared in the circle chat.
  const historyAfterJoin = await request(
    `/api/messages?kind=circle&targetId=${circle.id}`,
    { headers: auth(userB.token) },
  );
  check(
    '入圈后 agent 欢迎消息已生成',
    historyAfterJoin.data.some((m) => m.type === 'agent'),
  );

  // 4. Group chat send + history.
  const sent = await request('/api/messages', {
    method: 'POST',
    body: { kind: 'circle', targetId: circle.id, content: '周六老时间？' },
    headers: auth(userA.token),
  });
  check('群聊消息发送成功', sent.status === 201);

  const history = await request(
    `/api/messages?kind=circle&targetId=${circle.id}`,
    { headers: auth(userB.token) },
  );
  check('消息历史可拉取', history.data.some((m) => m.content === '周六老时间？'));

  // 5. Message like (zero push; data persists).
  const liked = await request(`/api/messages/${sent.data.id}/like`, {
    method: 'POST',
    headers: auth(userB.token),
  });
  check('群聊消息点赞生效', liked.data.liked === true && liked.data.likeCount === 1);

  // 6. Unread count for A (B replies first).
  await request('/api/messages', {
    method: 'POST',
    body: { kind: 'circle', targetId: circle.id, content: '到！' },
    headers: auth(userB.token),
  });
  const conversationsA = await request('/api/messages/conversations', {
    headers: auth(userA.token),
  });
  const circleConv = conversationsA.data.find((c) => c.kind === 'circle');
  check(
    '会话列表含未读数',
    circleConv?.unreadCount >= 1,
    `unread=${circleConv?.unreadCount}`,
  );

  // 7. Album upload (fake image bytes).
  const pngBytes = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63fcffff3f0300050001a5e22b0d0000000049454e44ae426082',
    'hex',
  );
  const form = new FormData();
  form.append('circleId', circle.id);
  form.append('file', new Blob([pngBytes], { type: 'image/png' }), 'test.png');
  const uploaded = await fetch(`${BASE}/api/photos/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${userA.token}` },
    body: form,
  });
  const uploadedData = await uploaded.json();
  check(
    '相册上传照片成功',
    uploaded.status === 201 && Boolean(uploadedData.url),
    uploadedData?.error,
  );

  // 8. Outsider cannot see the album (docs/02 acceptance).
  const outsiderAlbum = await request(`/api/photos/circles/${circle.id}/photos`, {
    headers: auth(userC.token),
  });
  check('圈外人看不到相册任何内容 (403)', outsiderAlbum.status === 403);

  // 9. Comment + comment like.
  const comment = await request(`/api/photos/${uploadedData.id}/comments`, {
    method: 'POST',
    body: { content: '下次再来！' },
    headers: auth(userB.token),
  });
  check('照片评论成功', comment.status === 201);
  const commentLiked = await request(
    `/api/photos/comments/${comment.data.id}/like`,
    {
      method: 'POST',
      headers: auth(userA.token),
    },
  );
  check('评论获赞成功', commentLiked.data.liked === true);

  // 10. Star friend.
  const starred = await request(
    `/api/circles/${circle.id}/members/${userB.user.id}/star`,
    { method: 'PUT', body: { starred: true }, headers: auth(userA.token) },
  );
  check('星标好友成功', starred.data.starred === true);

  // 11. Announcement (owner only).
  const announcement = await request(`/api/circles/${circle.id}/announcement`, {
    method: 'PUT',
    body: { content: '本周六下午两点老地方' },
    headers: auth(userA.token),
  });
  check('圈主发布公告成功', announcement.status === 200);
  const announcementDenied = await request(
    `/api/circles/${circle.id}/announcement`,
    { method: 'PUT', body: { content: '冒充' }, headers: auth(userB.token) },
  );
  check('非圈主不能改公告 (403)', announcementDenied.status === 403);

  // 12. Pin message inside the circle.
  const pin = await request(
    `/api/messages/circles/${circle.id}/pinned/${sent.data.id}`,
    { method: 'PUT', body: { pinned: true }, headers: auth(userB.token) },
  );
  check('圈内消息置顶成功', pin.data.pinned === true);

  // 13. Edit + recall.
  const edited = await request(`/api/messages/${sent.data.id}`, {
    method: 'PUT',
    body: { content: '周六老时间，改到三点？' },
    headers: auth(userA.token),
  });
  check('消息编辑成功', edited.data.content.includes('三点'));
  const recalled = await request(`/api/messages/${sent.data.id}`, {
    method: 'DELETE',
    headers: auth(userA.token),
  });
  check('消息撤回成功（占位）', recalled.data.deletedAt !== null);

  // 14. Invite code reset invalidates the old code.
  const reset = await request(`/api/circles/${circle.id}/invite-code/reset`, {
    method: 'POST',
    headers: auth(userA.token),
  });
  const oldCodeJoin = await request('/api/circles/join', {
    method: 'POST',
    body: { inviteCode: circle.inviteCode },
    headers: auth(userC.token),
  });
  check(
    '重置邀请码后旧码立即失效',
    reset.status === 200 && oldCodeJoin.status === 404,
  );

  // 15. Direct chat between circle members.
  const direct = await request('/api/messages', {
    method: 'POST',
    body: { kind: 'direct', targetId: userB.user.id, content: '私聊你一下' },
    headers: auth(userA.token),
  });
  check('圈内成员互可单聊', direct.status === 201);
  const outsiderDirect = await request('/api/messages', {
    method: 'POST',
    body: { kind: 'direct', targetId: userB.user.id, content: '我是圈外人' },
    headers: auth(userC.token),
  });
  check('圈外人不能单聊圈内成员 (403)', outsiderDirect.status === 403);

  console.log(`\n结果: ${passed} 通过, ${failed} 失败\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error('smoke test crashed:', error);
  process.exit(1);
});
