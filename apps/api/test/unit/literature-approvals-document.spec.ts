import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ApprovalError } from '../../src/modules/literature/approval/approval-errors';
import {
  acquireApprovalsLock,
  readApprovals,
  writeApprovalsAtomic,
} from '../../src/modules/literature/approval/approvals-document';
import { parseApprovals } from '../../src/modules/literature/domain/literature-approvals';

const SHA = 'a'.repeat(64);

const roots: string[] = [];

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'somewhere-approvals-'));
  mkdirSync(join(root, 'review'), { recursive: true });
  roots.push(root);
  return root;
}

function documentJson(): string {
  return JSON.stringify({
    schemaVersion: 1,
    approvals: [
      {
        workId: 'a-window-at-dusk',
        versionSha256: SHA,
        scope: 'ORIGINAL_TEXT',
        rightsType: 'LICENSED',
        evidenceKey: `a-window-at-dusk/${SHA}/original.json`,
        approvedBy: '维护者',
        approvedAt: '2026-11-01T00:00:00.000Z',
        expiresAt: null,
        file: 'approved/a-window-at-dusk.md',
        status: 'APPROVED',
      },
    ],
    withdrawals: [],
  });
}

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root !== undefined) {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

describe('审批清单写入', () => {
  it('原子替换后内容完整，临时文件被清理', () => {
    const root = makeRoot();
    writeApprovalsAtomic(root, parseApprovals(documentJson()));

    const target = join(root, 'approvals.json');
    expect(JSON.parse(readFileSync(target, 'utf8')).approvals).toHaveLength(1);
    expect(readdirSync(root).filter((name) => name.includes('.tmp-'))).toEqual([]);
  });

  it('rename 前中断时原文件不变、临时文件被清理', () => {
    const root = makeRoot();
    const target = join(root, 'approvals.json');
    writeApprovalsAtomic(root, parseApprovals(documentJson()));
    const before = readFileSync(target, 'utf8');

    expect(() =>
      writeApprovalsAtomic(
        root,
        { schemaVersion: 1, approvals: [], withdrawals: [] },
        {
          beforeRename: () => {
            throw new Error('模拟中断');
          },
        },
      ),
    ).toThrow(ApprovalError);

    expect(readFileSync(target, 'utf8')).toBe(before);
    expect(readdirSync(root).filter((name) => name.includes('.tmp-'))).toEqual([]);
  });

  it('并发操作被锁串行化，锁释放后可继续', () => {
    const root = makeRoot();
    const release = acquireApprovalsLock(root);

    try {
      expect(() => acquireApprovalsLock(root)).toThrowError(/正在进行/);
    } finally {
      release();
    }

    const second = acquireApprovalsLock(root);
    second();
  });

  it('审批清单不存在时返回空清单', () => {
    const root = makeRoot();
    const snapshot = readApprovals(root);
    expect(snapshot.exists).toBe(false);
    expect(snapshot.data.approvals).toEqual([]);
    expect(existsSync(join(root, 'approvals.json'))).toBe(false);
  });

  it('status 与数组不一致、file 越界都被拒绝', () => {
    const wrongStatus = JSON.parse(documentJson());
    wrongStatus.approvals[0].status = 'WITHDRAWN';
    expect(() => parseApprovals(JSON.stringify(wrongStatus))).toThrow(/status/);

    const unsafeFile = JSON.parse(documentJson());
    unsafeFile.approvals[0].file = '../approved/a.md';
    expect(() => parseApprovals(JSON.stringify(unsafeFile))).toThrow(/路径/);
  });

  it('旧条目缺少 file/status 仍然可读', () => {
    const legacy = JSON.parse(documentJson());
    delete legacy.approvals[0].file;
    delete legacy.approvals[0].status;

    const parsed = parseApprovals(JSON.stringify(legacy));
    expect(parsed.approvals[0]?.file).toBeNull();
    expect(parsed.approvals[0]?.status).toBe('APPROVED');
  });

  it('审批清单损坏时明确失败', () => {
    const root = makeRoot();
    writeFileSync(join(root, 'approvals.json'), '{ 坏 JSON', 'utf8');
    expect(() => readApprovals(root)).toThrowError(/不合法/);
  });
});
