import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../extension/select-translate.js', import.meta.url), 'utf8');
const draw = source.slice(source.indexOf('    function drawSelection('), source.indexOf('    function resumeVideos()', source.indexOf('    function drawSelection(')));

test('OCR box follows viewport coordinates on scaled, shifted and scrolled pages in either drag direction', () => {
  for (const [left, top, scale] of [[0, 0, 1], [0, -24, 1], [15, -300, 0.9], [-30, 20, 1.25]]) {
    const overlay = {
      offsetWidth: 1200, offsetHeight: 800,
      getBoundingClientRect: () => ({ left, top, width: 1200 * scale, height: 800 * scale }),
    };
    for (const reverse of [false, true]) {
      const style = {};
      const env = { overlay, box: { style }, startX: reverse ? 180 : 40, startY: reverse ? 240 : 216 };
      vm.runInNewContext(draw, env);
      env.drawSelection(reverse ? 40 : 180, reverse ? 216 : 240);
      assert.equal(Math.round(left + parseFloat(style.left) * scale), 40);
      assert.equal(Math.round(top + parseFloat(style.top) * scale), 216);
      assert.equal(Math.round(parseFloat(style.width) * scale), 140);
      assert.equal(Math.round(parseFloat(style.height) * scale), 24);
    }
  }
});

test('Reader OCR uses the PDF page pixels at zoom, including a gap between pages', () => {
  const section = source.slice(source.indexOf('  function cropPdfSelection'), source.indexOf('  function prepareOcrImage'));
  const calls = [];
  const page = top => ({width:800,height:1000,getBoundingClientRect:()=>({
    top, bottom:top+500, left:-50, right:350, width:400,height:500
  })});
  const pages = [page(-400),page(110),page(620)];
  const context = {
    document:{querySelectorAll:()=>pages},
    prepareOcrImage(w,h,paint) {
      paint({drawImage:(canvas,...args)=>calls.push([pages.indexOf(canvas),...args])},w*3,h*3);
      return 'crop';
    }
  };
  vm.runInNewContext(section,context);
  assert.equal(context.cropPdfSelection({left:10,top:80,right:60,bottom:130,width:50,height:50}),'crop');
  assert.deepEqual(calls,[[0,120,960,100,40,12,12,150,60],[1,120,0,100,40,12,102,150,60]]);
  assert.equal(context.cropPdfSelection({left:400,top:100,right:450,bottom:150,width:50,height:50}),null);
});

test('scanned PDF selections bypass captureVisibleTab and preserve the OCR result for saving', () => {
  const section = source.slice(source.indexOf('  function executeCropAndOcr'),source.indexOf('  function startOcrSnip'));
  const requests = [];
  let result;
  const context = {
    window:{__WORDTAP_PDF_SOURCE__:{isPdf:true,title:'scan.pdf',url:'scan.pdf'}},
    tipToken:1,hideAll(){},isContextValid:()=>true,selectionSourceUrl:()=>'',detectContextLanguage:()=>'en',
    settings:{targetLang:'ar'},showLoadingCard(){},cropPdfSelection:()=> 'page pixels',
    origEl:{classList:{add(){}}},speakBtn:{},posBadge:{style:{}},vformBadge:{style:{}},RTL_LANGS:['ar'],
    safeSendMessage(msg,cb){requests.push(msg.type);assert.equal(msg.image,'page pixels');
      cb({ok:true,text:'inferior',translation:'أدنى',src:'en'});},
    finaliseCard(_rect,_translation,_rtl,entry){result=entry}
  };
  vm.runInNewContext(section,context);
  context.executeCropAndOcr({});
  assert.deepEqual(requests,['ocr:process']);
  assert.equal(result.ocr,true);
  assert.equal(result.source,'pdf');
  assert.equal(result.translation,'أدنى');
});
