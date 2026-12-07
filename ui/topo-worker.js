import { feature } from '../vendor/topojson-client.mjs';

self.onmessage = ({ data }) => {
 try {
  const result =
   data.data?.type === 'Topology' ? feature(data.data, data.data.objects[data.object]) : data.data;
  self.postMessage({ ok: true, result });
 } catch (error) {
  self.postMessage({ ok: false, error: String(error) });
 }
};
