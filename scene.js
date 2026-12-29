// 横向正投影场景。远景独立平铺，车站和列车共享站距与原点。
const scene = (() => {
  const repeat = (n, draw) => Array.from({length:n}, (_,i) => draw(i)).join('');
  const trees = repeat(28, i => {
    const x = 32*i + (i%3)*5, h = 10 + i*23%19;
    return `<g transform="translate(${x} 0)"><path d="M0 0v-30" stroke="var(--trunk)" stroke-width="3"/>
      <ellipse cy="-${h}" rx="${h*.72}" ry="${h}" fill="var(--leaf${i%3})"/>
      <ellipse cx="-4" cy="-${h*1.25}" rx="${h*.42}" ry="${h*.66}" fill="#fff" opacity=".10"/></g>`;
  });
  const blocks = repeat(36,i => {
    const h = 32 + i*71%58, w = 21 + i*53%23;
    return `<g transform="translate(${i*25} ${154-h})">
      <path d="M0 0h${w}v${h}H0Z" fill="var(--city${i%2})"/>
      <path d="M0 0h9v${h}H0Z" fill="#fff" opacity=".19"/>
      <path d="M13 6h${w-17}v${h-7}H13Z" fill="url(#windows)"/></g>`;
  });
  function landscape(width) {
    return `<svg class="land" aria-hidden="true" width="${width}" height="244">
      <defs>
        <pattern id="windows" width="6" height="7" patternUnits="userSpaceOnUse">
          <path d="M0 1h3v3H0Z" fill="var(--glass)"/>
        </pattern>
        <g id="grove">${trees}</g>
        <g id="cloud" fill="var(--cloud)"><path d="M0 0q2-8 15-7q4-13 21-9q6-21 27-17q18 3 19 20q17-5 25 8q15-1 20 5Z"/></g>
        <pattern id="skyline" width="896" height="244" patternUnits="userSpaceOnUse">
          <circle cx="708" cy="54" r="23" fill="var(--sun)"/>
          <use href="#cloud" transform="translate(48 58) scale(.8)"/>
          <use href="#cloud" transform="translate(618 72) scale(.65)"/>
          <use href="#cloud" transform="translate(368 35) scale(.48)"/>
          <path d="M0 91L90 56l80 36 120-29 123 31 169-38 61 36 125-29 128 28v65H0Z" fill="var(--hill)"/>
          ${blocks}
          <g fill="var(--landmark)">
            <path d="M198 132L178 49l28-7 37 21-16 64h-16l12-56-24-12 14 73Z"/>
            <path d="M178 49l28-7 37 21-20 8-24-12Z" fill="var(--city0)"/>
            <path d="M271 126Q281 74 271 20l15-5 17 5q-10 54 0 106Z"/>
            <path d="M286 15l17 5q-10 54 0 106h-17Z" fill="url(#windows)"/>
            <path d="M264 126V49l-20 5v72ZM308 126V67l25-6v65Z"/>
            <path d="M788 123V71h36v52ZM776 86q20-6 30-18q10 12 30 18ZM782 74q17-5 24-17q7 12 24 17ZM787 62q15-6 19-19q4 13 19 19Z"/>
          </g>
          <use href="#grove" y="160"/>
          <path d="M0 157h896v87H0Z" fill="var(--ground)"/>
          <path d="M0 206h896v28H0Z" fill="var(--road)"/>
          <path d="M0 220h896" stroke="var(--glass)" stroke-width="2" stroke-dasharray="24 12"/>
          <g transform="translate(0 251) scale(1 .52)"><use href="#grove"/></g>
        </pattern>
      </defs>
      <rect width="100%" height="244" fill="url(#skyline)"/>
    </svg>`;
  }

  function bridge(width,gap,start,count) {
    const span = (count-1)*gap;
    return `<svg aria-hidden="true" class="viaduct" width="${width}" height="244">
      <defs>
        <pattern id="ties" width="11" height="22" patternUnits="userSpaceOnUse">
          <path d="M2 0h3L0 22h-3ZM13 0h3l-5 22H8Z" fill="var(--tie)"/>
        </pattern>
        <g id="rails">
          <path d="M0 0h${width}v22H0Z" fill="var(--bed)"/>
          <path d="M0 0h${width}v22H0Z" fill="url(#ties)"/>
          <path d="M0 5h${width}M0 16h${width}" stroke="var(--steel)" stroke-width="4"/>
          <path d="M0 4h${width}M0 15h${width}" stroke="#d7e5e5" stroke-width="1.4"/>
        </g>
        <g id="support">
          <path d="M-12 223l16-8h65l-16 8Z" fill="#18314b" opacity=".15"/>
          <path d="M-22 190h44l-14 14v19H-9v-19Z" fill="var(--concrete)"/>
          <path d="M8 223v-19l14-14h12l-14 14v14Z" fill="var(--shade)"/>
        </g>
      </defs>
      ${repeat(count*2-1,i=>`<use href="#support" x="${start+i*gap/2}"/>`)}
      <path d="M0 106h${width}v92H0Z" fill="var(--concrete)"/>
      <path d="M0 109h${width}v73H0Z" fill="var(--shade)"/>
      <use href="#rails" y="110"/><use href="#rails" y="164"/>
      <path d="M0 188h${width}" stroke="var(--edge)" stroke-width="4"/>
      <path d="M0 196h${width}" stroke="var(--shade)" stroke-width="5"/>
      ${repeat(count,i=>`<g transform="translate(${start+i*gap} 0)">
        <path d="M-44 159h88v5h-88Z" fill="var(--steel)"/>
        <path d="M-40 159q-4 0-3-4l6-16q2-4 6-4h80q5 0 3 5l-6 15q-1 4-6 4Z" fill="var(--platform)"/>
        <path d="M-36 138h86M-41 156h85" stroke="#ebae40" stroke-width="2" stroke-dasharray="4 1"/>
      </g>`)}
      <path d="M${start} 148h${span}" stroke="var(--line)" stroke-width="3" stroke-linecap="round"/>
    </svg>`;
  }

  // 同一车型按方向翻转。顶盖、挡风玻璃、车门及轮组分别绘制。
  const carriage = `<svg viewBox="0 0 110 40" aria-hidden="true">
    <ellipse cx="55" cy="34" rx="53" ry="5" fill="#142235" opacity=".26"/>
    <path d="M4 26h97v6l-6 3H10Z" fill="#22384a"/>
    <path d="M10 3h83q7 0 11 9l5 12-8 7H2V12Z" fill="#b4c9d5"/>
    <path d="M10 3h81q6 0 9 4l-9 5H1Z" fill="#f5fcff"/>
    <path d="M17 5h25l-4 4H13ZM63 5h19l-4 4H59Z" fill="#c6d5de"/>
    <path d="M1 11h88q7 0 10 9l3 10Q101 33 94 33H1Z" fill="#edf4f8"/>
    <path d="M1 12h87q6 0 10 10H1Z" fill="#183447"/>
    <path d="M89 12l11-5q6 5 8 14l-10 3Z" fill="#102738"/>
    <path d="M94 13l6-4 3 4-6 6Z" fill="#668fa0"/>
    <path d="M1 23H98l10-3 1 5-10 3H1Z" fill="currentColor"/>
    <path d="M4 14h80v6H4Z" fill="#618797"/>
    ${repeat(2,i=>`<g transform="translate(${i*44} 0)">
      <path d="M12 14v6M34 14v6" stroke="#183447" stroke-width="2"/>
      <path d="M15 11h16v21H15Z" fill="#b5cbd7" stroke="#7896a5" stroke-width=".65"/>
      <path d="M17 13h5v9h-5ZM24 13h5v9h-5Z" fill="#203e53"/>
      <path d="M15 23h16v5H15Z" fill="currentColor"/>
    </g>`)}
    <path d="M47 7v25h5V4Z" fill="#304755"/>
    <path d="M101 26l6-2" stroke="#fff8bd" stroke-width="3"/>
  </svg>`;
  return { landscape, bridge, carriage };
})();
