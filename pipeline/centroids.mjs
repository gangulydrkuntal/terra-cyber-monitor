// Builds country and US-state centroids (largest polygon) + simplified geometry for the map.
import fs from 'node:fs';
import {feature} from 'topojson-client';
import {geoCentroid, geoArea} from 'd3-geo';
const world = JSON.parse(fs.readFileSync('node_modules/world-atlas/countries-50m.json'));
const us = JSON.parse(fs.readFileSync('node_modules/us-atlas/states-10m.json'));
const main = f => {
  if (f.geometry.type !== 'MultiPolygon') return geoCentroid(f);
  let best = null, a = -1;
  for (const p of f.geometry.coordinates) { const g={type:'Polygon',coordinates:p}; const ar=geoArea(g); if (ar>a){a=ar;best=g;} }
  return geoCentroid(best);
};
const out = {countries:{}, states:{}};
for (const f of feature(world, world.objects.countries).features) out.countries[f.properties.name] = main(f).map(x=>+x.toFixed(3));
for (const f of feature(us, us.objects.states).features) out.states[f.properties.name] = main(f).map(x=>+x.toFixed(3));
fs.writeFileSync('pipeline/centroids.json', JSON.stringify(out));
// Map geometry for the front end: Natural Earth 1:10m "India point of view" boundaries, which follow
// the Government of India's official boundary (all of Jammu & Kashmir and Ladakh, including
// Aksai Chin, Gilgit-Baltistan and PoK, and Arunachal Pradesh shown as India). Regenerate with:
//   curl -LO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries_ind.geojson
//   npx mapshaper ne_10m_admin_0_countries_ind.geojson -filter-fields NAME -rename-fields name=NAME \
//     -filter 'name != "Antarctica"' -simplify 15% keep-shapes -clean -rename-layers countries \
//     -o format=topojson quantization=1e5 pipeline/countries-india-view.topo.json
fs.copyFileSync('pipeline/countries-india-view.topo.json', 'public/data/countries.json');
console.log(Object.keys(out.countries).length, Object.keys(out.states).length);
