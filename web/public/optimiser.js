export async function initialiseOptimiser() {}

export async function optimiseFile(file, mode) {
  const response = await fetch('/optimise?mode=' + encodeURIComponent(mode), {
    method: 'POST', headers: {'Content-Type': 'application/octet-stream'}, body: await file.arrayBuffer()
  });
  if (!response.ok) throw new Error((await response.json()).error);
  return response.blob();
}
