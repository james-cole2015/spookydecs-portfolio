import { describe, it, expect, vi, beforeEach } from 'vitest';

const rasterize = vi.fn();
vi.mock('../../../../packages/ui/src/lib/rasterizePdf', () => ({
  rasterizePdfToImage: (...a: unknown[]) => rasterize(...a),
}));

import { isPdfFile, normalizeUploadFiles } from '../../../../packages/ui/src/lib/normalizeUpload';

const file = (name: string, type: string) => new File(['x'], name, { type });

beforeEach(() => {
  rasterize.mockReset();
  rasterize.mockImplementation(async (f: File) =>
    new File(['j'], f.name.replace(/\.pdf$/i, '.jpg'), { type: 'image/jpeg' }),
  );
});

describe('isPdfFile', () => {
  it('matches by MIME, by extension, and with empty type', () => {
    expect(isPdfFile(file('a.bin', 'application/pdf'))).toBe(true);
    expect(isPdfFile(file('a.PDF', ''))).toBe(true);
    expect(isPdfFile(file('a.jpg', 'image/jpeg'))).toBe(false);
  });
});

describe('normalizeUploadFiles (PDF)', () => {
  it('converts a PDF to a JPEG file', async () => {
    const [out] = await normalizeUploadFiles([file('receipt.pdf', 'application/pdf')]);
    expect(out.type).toBe('image/jpeg');
    expect(out.name).toBe('receipt.jpg');
  });

  it('passes images through by reference without loading the rasterizer', async () => {
    const jpg = file('a.jpg', 'image/jpeg');
    const png = file('b.png', 'image/png');
    const out = await normalizeUploadFiles([jpg, png]);
    expect(out[0]).toBe(jpg);
    expect(out[1]).toBe(png);
    expect(rasterize).not.toHaveBeenCalled();
  });

  it('preserves order in a mixed list', async () => {
    const jpg = file('a.jpg', 'image/jpeg');
    const out = await normalizeUploadFiles([file('r.pdf', 'application/pdf'), jpg]);
    expect(out.map((f) => f.name)).toEqual(['r.jpg', 'a.jpg']);
    expect(out[1]).toBe(jpg);
  });

  it('throws a readable error when the PDF cannot be rasterized', async () => {
    rasterize.mockRejectedValue(new Error('bad xref'));
    await expect(normalizeUploadFiles([file('bad.pdf', 'application/pdf')])).rejects.toThrow(
      /Could not read PDF "bad.pdf"/,
    );
  });

  it('surfaces a notice when the rasterizer reports truncation', async () => {
    rasterize.mockImplementation(async (f: File, o: { onTruncated?: (t: number, m: number) => void }) => {
      o.onTruncated?.(6, 4);
      return new File(['j'], f.name.replace(/\.pdf$/i, '.jpg'), { type: 'image/jpeg' });
    });
    const notices: string[] = [];
    await normalizeUploadFiles([file('long.pdf', 'application/pdf')], { onNotice: (m) => notices.push(m) });
    expect(notices).toEqual(['"long.pdf" has 6 pages; only the first 4 were attached.']);
  });
});
