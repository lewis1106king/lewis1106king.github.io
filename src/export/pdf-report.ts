function jpegPdf(images: Array<{ bytes: Uint8Array; width: number; height: number }>): Blob {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let offset = 0;
  const push = (text: string) => {
    const bytes = encoder.encode(text);
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  push('%PDF-1.4\n');
  const kids: string[] = [];
  const objects: Array<() => void> = [];
  images.forEach((image, index) => {
    const pageId = 3 + index * 3;
    const contentId = pageId + 1;
    const imageId = pageId + 2;
    kids.push(`${pageId} 0 R`);
    objects.push(() => {
      offsets[pageId] = offset;
      push(`${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentId} 0 R /Resources << /XObject << /Im0 ${imageId} 0 R >> >> >>\nendobj\n`);
    });
    objects.push(() => {
      offsets[contentId] = offset;
      const stream = 'q 595 0 0 842 0 0 cm /Im0 Do Q';
      push(`${contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`);
    });
    objects.push(() => {
      offsets[imageId] = offset;
      push(`${imageId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.length} >>\nstream\n`);
      pushBytes(image.bytes);
      push('\nendstream\nendobj\n');
    });
  });
  offsets[1] = offset;
  push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  offsets[2] = offset;
  push(`2 0 obj\n<< /Type /Pages /Count ${images.length} /Kids [${kids.join(' ')}] >>\nendobj\n`);
  objects.forEach((write) => write());
  const xref = offset;
  const maxId = 2 + images.length * 3;
  push(`xref\n0 ${maxId + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= maxId; id += 1) push(`${String(offsets[id] ?? 0).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const merged = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of chunks) {
    merged.set(chunk, cursor);
    cursor += chunk.length;
  }
  return new Blob([merged], { type: 'application/pdf' });
}

async function pageImage(lines: string[], map?: HTMLCanvasElement | null): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('보고서를 그릴 수 없습니다.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#0B1220';
  ctx.font = '28px Pretendard, sans-serif';
  lines.forEach((line, index) => ctx.fillText(line, 64, 80 + index * 42));
  if (map) ctx.drawImage(map, 64, 80 + lines.length * 42, 1100, 620);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('이미지 실패')), 'image/jpeg', 0.86));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { bytes, width: canvas.width, height: canvas.height };
}

export async function downloadPdfReport(input: {
  title: string;
  lines: string[];
  mapCanvas?: HTMLCanvasElement | null;
}): Promise<void> {
  await document.fonts.ready;
  const image = await pageImage([input.title, ...input.lines], input.mapCanvas);
  const pdf = jpegPdf([image]);
  const url = URL.createObjectURL(pdf);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'teams-sim-report.pdf';
  link.click();
  URL.revokeObjectURL(url);
}
