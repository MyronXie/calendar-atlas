export function createSources({
 getCsvVersion,
 setCsvVersion,
 reference,
 setupReference,
 requireSourceResponse,
 refresh,
 reportSource,
 updateDataTimes,
 toast,
}) {
 let readSequence = 0;
 let appliedSequence = 0;
 async function readCSV() {
  const sequence = ++readSequence;
  const response = await fetch('api/places', { cache: 'no-store' });
  await requireSourceResponse(response);
  const data = await response.json();
  // A delayed startup read must not replace a newer reload or a completed edit.
  if (sequence < appliedSequence) return;
  appliedSequence = sequence;
  setCsvVersion(data.version);
  reference.places = data.places;
  setupReference();
  return data;
 }

 async function writeCSV(updates, version = getCsvVersion()) {
  const response = await fetch('api/places', {
   method: 'POST',
   headers: { 'Content-Type': 'application/json', 'X-Atlas-Write': '1' },
   body: JSON.stringify({ version, updates }),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'CSV 保存失败');
  appliedSequence = ++readSequence;
  setCsvVersion(data.version);
  reference.places = data.places;
  setupReference();
  refresh();
  reportSource('places');
  updateDataTimes(['places']);
  toast.show('地点已保存');
 }

 return { readCSV, writeCSV };
}
