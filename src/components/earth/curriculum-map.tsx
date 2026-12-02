'use client';

// GIS Curriculum Map: maps every EARTH COMMONS department to standard course units
// and UN daily-use cases, with a downloadable 12-week syllabus (Markdown + print PDF).
// For teachers adopting the platform for a semester with zero external tools.
import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { GraduationCap, Download, Printer } from 'lucide-react';

const CURRICULUM: {
  week: string;
  unit: string;
  departments: string;
  lab: string;
  unUse: string;
}[] = [
  { week: '1', unit: 'What GIS is: layers, attributes, projections', departments: 'Atlas, MAPY', lab: 'LAB 1-2 (bbox, degrees vs km)', unUse: 'Context baseline map for a SitRep' },
  { week: '2', unit: 'Coordinate systems and scale', departments: 'Testing Lab (UTM/MGRS/scale), MAPY', lab: 'LAB 4 (reproject-info)', unUse: 'Field data collection grids (HOTOSM style)' },
  { week: '3', unit: 'Vector data models and sources', departments: 'Data Library, Atlas', lab: 'LAB 5 (buffer a city)', unUse: 'Facility exposure screening' },
  { week: '4', unit: 'Geocoding and gazetteers', departments: 'Atlas search, Place Intel', lab: 'LAB 5 (geocode input)', unUse: 'Where-is-my-office queries in crisis response' },
  { week: '5', unit: 'Buffer and proximity analysis', departments: 'GIS LAB, Builder', lab: 'LAB 12 (service-area buffers)', unUse: 'Health-facility catchment estimates' },
  { week: '6', unit: 'Overlay: intersect, union, difference', departments: 'GIS LAB', lab: 'LAB 7-9 (rivers, lakes, coverage gap)', unUse: 'Floodplain vs settlement overlay (GloFAS)' },
  { week: '7', unit: 'Spatial statistics: centroids, hulls, distributions', departments: 'GIS LAB', lab: 'LAB 10-11 (mean center, hull)', unUse: 'Displacement cluster summaries' },
  { week: '8', unit: 'Raster basics and satellite imagery', departments: 'Time Machine, MAPY Imagery preset', lab: 'GIBS compare exercise', unUse: 'Damage proxy mapping after events' },
  { week: '9', unit: 'Remote sensing time series', departments: 'Time Machine (2002 to today)', lab: 'Time animation worksheet', unUse: 'Multi-date change screening (UNOSAT style)' },
  { week: '10', unit: 'Weather, hazards and real-time feeds', departments: 'Earth Watch, Place Intel, Alerts digest', lab: 'Place Intel brief exercise', unUse: 'Early warning digest composition (GDACS/USGS)' },
  { week: '11', unit: 'Predictive and climate screening', departments: 'Earth Futures, Place Intel climate', lab: 'Futures DEM + precipitation anomaly', unUse: 'Climate risk screening for programme sites' },
  { week: '12', unit: 'Suitability planning and communication', departments: 'Earth Builder, Testing Lab reports, Thesis', lab: 'Builder MCDA site exercise', unUse: 'Programme siting memo with transparent scoring' },
];

export function CurriculumMap() {
  const [open, setOpen] = useState(false);

  const downloadMd = () => {
    const lines: string[] = [];
    lines.push('# EARTH COMMONS 12-week GIS syllabus');
    lines.push('');
    lines.push('Every week uses only EARTH COMMONS departments and open datasets. No external tools required.');
    lines.push('');
    lines.push('| Week | Course unit | Departments | Guided lab | UN daily-use case |');
    lines.push('|---|---|---|---|---|');
    for (const r of CURRICULUM) lines.push(`| ${r.week} | ${r.unit} | ${r.departments} | ${r.lab} | ${r.unUse} |`);
    lines.push('');
    lines.push('Assessment suggestion: weeks 4, 8 and 12 each end with one artifact: a Place Brief PDF (week 4), a two-date Time Machine comparison with honest labels (week 8), and a Builder suitability dossier with the professional-review banner (week 12).');
    lines.push('');
    lines.push('Data provenance: OpenStreetMap (ODbL), Natural Earth (public domain), NASA GIBS, GloFAS via Open-Meteo, CMIP6 via Open-Meteo, USGS, GDACS, RainViewer, Copernicus DEM GLO-30, OpenAlex/Crossref for citations.');
    lines.push('');
    lines.push('Built by MuhammadWhiz | Licensed for educational use');
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'earth-commons-12-week-gis-syllabus.md';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const printSyllabus = () => {
    const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] as string));
    const rows = CURRICULUM.map((r) => `<tr><td>${r.week}</td><td>${esc(r.unit)}</td><td>${esc(r.departments)}</td><td>${esc(r.lab)}</td><td>${esc(r.unUse)}</td></tr>`).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>EARTH COMMONS 12-week GIS syllabus</title><style>
      body { font-family: Georgia, serif; max-width: 760px; margin: 36px auto; color: #16241c; line-height: 1.5; }
      h1 { font-size: 20px; border-bottom: 2px solid #0f6e52; padding-bottom: 6px; }
      table { border-collapse: collapse; width: 100%; font-size: 12px; }
      th, td { border: 1px solid #b8c4bb; padding: 6px 8px; text-align: left; }
      th { background: #eef4ee; }
      .foot { color: #5a6b60; font-size: 11px; margin-top: 18px; }
    </style></head><body>
      <h1>EARTH COMMONS 12-week GIS syllabus</h1>
      <p>Every week uses only EARTH COMMONS departments and open datasets. No external tools required.</p>
      <table><thead><tr><th>Wk</th><th>Course unit</th><th>Departments</th><th>Guided lab</th><th>UN daily-use case</th></tr></thead><tbody>${rows}</tbody></table>
      <p>Assessment: week 4 ends with a Place Brief PDF; week 8 with a two-date Time Machine comparison with honest labels; week 12 with a Builder suitability dossier carrying the professional-review banner.</p>
      <p class="foot">Data provenance: OpenStreetMap (ODbL), Natural Earth (public domain), NASA GIBS, GloFAS via Open-Meteo, CMIP6 via Open-Meteo, USGS, GDACS, RainViewer, Copernicus DEM GLO-30, OpenAlex/Crossref.<br/>Built by MuhammadWhiz | Licensed for educational use</p>
    </body></html>`;
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(iframe);
    iframe.srcdoc = html;
    iframe.onload = () => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 4000);
    };
  };

  return (
    <Card className="mt-4">
      <CardHeader className="pb-1">
        <CardTitle className="text-sm flex items-center gap-1.5">
          <GraduationCap className="h-4 w-4 text-primary" /> GIS Curriculum Map: adopt EARTH COMMONS for a semester
        </CardTitle>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground space-y-2">
        <p>
          Every department maps to a standard GIS course unit and to UN daily-use patterns (situation-report basemaps, damage screening, exposure snapshots, humanitarian basemaps after the HOTOSM field-mapping workflow). Teachers can run a full semester with zero external tools.
        </p>
        <div className="flex gap-2 flex-wrap">
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setOpen((o) => !o)}>
            {open ? 'Hide curriculum' : 'Show 12-week map'}
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={downloadMd}>
            <Download className="h-3 w-3 mr-1" /> Syllabus (Markdown)
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={printSyllabus}>
            <Printer className="h-3 w-3 mr-1" /> Syllabus (print PDF)
          </Button>
        </div>
        {open && (
          <div className="overflow-x-auto scroll-slim max-h-72 overflow-y-auto border rounded">
            <table className="w-full text-[11px]">
              <thead className="bg-muted/60 sticky top-0">
                <tr>
                  <th className="text-left px-2 py-1.5">Wk</th>
                  <th className="text-left px-2 py-1.5">Course unit</th>
                  <th className="text-left px-2 py-1.5">Departments</th>
                  <th className="text-left px-2 py-1.5">Guided lab</th>
                  <th className="text-left px-2 py-1.5">UN daily-use case</th>
                </tr>
              </thead>
              <tbody>
                {CURRICULUM.map((r) => (
                  <tr key={r.week} className="border-t">
                    <td className="px-2 py-1.5 tnum">{r.week}</td>
                    <td className="px-2 py-1.5">{r.unit}</td>
                    <td className="px-2 py-1.5">{r.departments}</td>
                    <td className="px-2 py-1.5">{r.lab}</td>
                    <td className="px-2 py-1.5">{r.unUse}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-[10px]">
          Syllabus content is authored for this platform and grounded in the feature set that actually ships; the UN-use column describes everyday humanitarian GIS workflows the labs exercise, not an affiliation with any UN body.
        </p>
      </CardContent>
    </Card>
  );
}
