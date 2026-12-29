// 天际线按视口居中构图。城市与轨道分层，横向滑动时保持城市远景稳定。
const scene = (() => {
  const repeat = (n, draw) => Array.from({length:n}, (_,i) => draw(i)).join('');

  // 写字楼：玻璃立面、背光面、幕墙龙骨、楼顶机房。
  function tower(x,y,w,kind=0) {
    const side = Math.round(w*.29), h = 145-y;
    const crown = kind===1 ? 'M0 0L'+w+' -7V'+h+'H0Z'
      : kind===2 ? `M0 0h${w*.22}v-5h${w*.56}v5H${w}v${h}H0Z`
      : `M0 0h${w}v${h}H0Z`;
    return `<g transform="translate(${x} ${y})">
      ${kind===0 ? `<path d="M4 1v-4h${w*.46}v4" fill="var(--city1)"/>` : ''}
      <path d="${crown}" fill="url(#facade)"/>
      <path d="${crown}" fill="url(#${['office','louvers','ribs'][kind]})"/>
      <path d="M0 0h${side}v${h}H0Z" fill="var(--facet)" opacity=".3"/>
      <path d="M${side} 0v${h}M${w-2} 0v${h}" stroke="var(--shine)" stroke-width=".8"/>
    </g>`;
  }

  // 中国尊：收腰轮廓、顶冠与沿曲面收束的竖向分格。
  function zun() {
    const shape='M-20 127Q-7 48 -16 8Q0 0 16 8Q7 48 20 127Z';
    return `<g>
      <path d="${shape}" fill="url(#zunFace)"/>
      <path d="${shape}" fill="url(#louvers)" opacity=".6"/>
      <path d="M-16 8Q-7 48 -20 127H-8Q-2 54 -7 9Z" fill="var(--facet)" opacity=".4"/>
      <path d="M7 9Q2 68 9 127H19Q7 54 16 8Z" fill="var(--shine)" opacity=".4"/>
      <g fill="none" stroke="var(--shine)" stroke-width=".67" opacity=".78">
        ${repeat(11,i=>{const x=i-5;return `<path d="M${3*x} 9 Q${1.4*x} 54 ${3.8*x} 126"/>`;})}
        <path d="M-16 8Q0 15 16 8M-14 14Q0 20 14 14M-13 38q13 3 26 0M-13 71h26M-16 97h32"/>
      </g>
      <path d="M-16 8Q0 0 16 8Q0 13 -16 8Z" fill="var(--city0)" stroke="var(--shine)" stroke-width=".9"/>
      <path d="M-11 8Q0 4 11 8Q0 10 -11 8Z" fill="var(--facet)" opacity=".5"/>
      <path d="M-14 17Q0 22 14 17" stroke="var(--crown)" stroke-width="1.6" fill="none"/>
    </g>`;
  }

  // 央视总部：西南侧视角，两座塔楼从宽脚向内倾斜，悬挑在前方转折。
  function cctv() {
    const west = 'M-32 8L6 -2 5 23 -18 30 -33 104H-51Z';
    const south = 'M6 -2L33 17 50 104H33L20 32 5 23Z';
    const inner = 'M-18 30L-9 37 -21 104H-33Z M20 32L12 38 23 104H33Z';
    return `<g id="cctv-hq" stroke-linejoin="round" opacity=".84">
      <defs>
        <pattern id="cctvGlass" width="12" height="14" patternUnits="userSpaceOnUse">
          <path d="M0 3.5h12M0 7h12M0 10.5h12M3 0v14M9 0v14" stroke="var(--shine)" stroke-width=".45" opacity=".46"/>
          <path d="M0 0L12 14M12 0L0 14" stroke="var(--steel)" stroke-width=".9" opacity=".54"/>
          <path d="M0 1L12 15M12 1L0 15" stroke="var(--shine)" stroke-width=".5" opacity=".66"/>
          <path d="M3 7h2M9 10.5h1.5" stroke="var(--lit)" opacity=".65"/>
        </pattern>
        <pattern id="cctvWest" href="#cctvGlass" patternTransform="matrix(.94 -.26 -.2 1 6 -2)"/>
        <pattern id="cctvSouth" href="#cctvGlass" patternTransform="matrix(.74 .43 .19 1 6 -2)"/>
      </defs>
      <path d="M-30 81H30V104H-30Z" fill="var(--facet)"/>
      <path d="${inner}" fill="var(--steel)"/>
      <path d="${inner}" fill="url(#cctvGlass)" opacity=".57"/>
      <path d="M-18 30L5 23 20 32 12 38 2 34 -9 37Z" fill="var(--steel)"/>
      <path d="M-18 30L5 23 2 34 -9 37Z" fill="var(--facet)" opacity=".57"/>
      <path d="M-14 32L-3 29M10 29l6 4" stroke="var(--lit)" stroke-width=".9" stroke-dasharray="1 3"/>
      <path d="${west}" fill="url(#facade)"/>
      <path d="${south}" fill="var(--facet)"/>
      <path d="${south}" fill="var(--steel)" opacity=".22"/>
      <path d="${west}" fill="url(#cctvWest)"/>
      <path d="${south}" fill="url(#cctvSouth)"/>
      <path d="M-32 8L6 -2 33 17M6 -2L5 23M-33 104L-18 30 5 23 20 32 33 104" fill="none" stroke="var(--shine)" stroke-width=".9"/>
      <path d="M-51 104L-32 8M33 17L50 104M-21 104L-9 37 2 34 12 38 23 104" fill="none" stroke="var(--steel)" stroke-width=".85"/>
    </g>`;
  }

  // 祈年殿的三重檐逐层收分，柱廊只露在最下层屋檐下。
  function temple() {
    const roof = `<path d="M-50 17Q-22 16 0 0Q22 16 50 17Q0 25 -50 17Z" fill="var(--roof)"/>
      <g stroke="var(--shine)" stroke-width=".8" opacity=".5" fill="none">
        ${repeat(13,i=>`<path d="M${(i-6)*1.2} 5Q${(i-6)*3.6} 15 ${(i-6)*7} ${20-(i-6)**2*.06}"/>`)}
      </g>
      <path d="M-50 17Q0 24 50 17L39 22Q0 27 -39 22Z" fill="var(--facet)"/>
      <path d="M-50 17Q0 24 50 17" fill="none" stroke="var(--crown)" stroke-width="1.3"/>
      <path d="M-38 21Q0 26 38 21" stroke="var(--crown)" stroke-dasharray="2 3" fill="none"/>`;
    return `<g>
      <path d="M-35 47H35V70H-35Z" fill="var(--pillar)"/>
      ${repeat(9,i=>`<path d="M${-32+i*8} 51v19" stroke="var(--shade)" stroke-width="4"/>`)}
      <g transform="translate(0 29)">${roof}</g>
      <g transform="translate(0 15) scale(.83 .9)">${roof}</g>
      <g transform="scale(.65 .95)">${roof}</g>
      <path d="M0 -8V2" stroke="var(--goldRoof)" stroke-width="2"/><circle cy="-3" r="3" fill="var(--goldRoof)"/>
      ${repeat(3,i=>`<path d="M${-44-i*6} ${70+i*5}h${88+i*12}" stroke="var(--city0)" stroke-width="5"/>
        <path d="M${-44-i*6} ${68+i*5}h${88+i*12}" stroke="var(--shine)" stroke-width="2" stroke-dasharray="1.5 2"/>`)}
    </g>`;
  }

  // 望京 SOHO：弧形楼层线沿立面转折，裁到塔身边缘。
  function soho() {
    const face = 'M-46 90C-42 51 -12 4 8 2C27 0 42 53 44 90Z';
    return `<defs>
      <clipPath id="sohoFace"><path d="${face}"/></clipPath>
      <g id="sohoTower" clip-path="url(#sohoFace)">
        <path d="${face}" fill="url(#steelFace)"/>
        <path d="M8 2Q29 29 15 90H44V0Z" fill="var(--facet)" opacity=".28"/>
        <g fill="none" stroke="var(--shine)" stroke-width="1.35" opacity=".7">
          ${repeat(20,i=>`<path d="M-48 ${i*4.6+2}q57 12 95 -4"/>`)}
        </g>
      </g>
    </defs>
    <use href="#sohoTower" transform="translate(-47 31) scale(.64)"/>
    <use href="#sohoTower" transform="translate(36 18) scale(-.8 .8)"/>
    <use href="#sohoTower" x="-4"/>`;
  }

  function tvTower() {
    return `<g>
      <path d="M-6 130Q-2 98 -2 52H2Q2 98 6 130" fill="url(#steelFace)"/>
      <path d="M0 42V4" stroke="var(--facet)" stroke-width="1.8"/>
      <path d="M0 25V2" stroke="var(--pillar)" stroke-dasharray="3 2" stroke-width="2"/>
      <path d="M-6 39L-4 34H4L6 39Z" fill="var(--landmark)"/>
      <path d="M-13 40Q0 36 13 40Q10 51 3 54H-3Q-10 51 -13 40Z" fill="url(#steelFace)"/>
      <path d="M-12 41Q0 43 12 41L10 45Q0 47 -10 45Z" fill="var(--steel)" opacity=".72"/>
      <path d="M-13 40Q0 42 13 40M-10 46Q0 48 10 46" stroke="var(--crown)" stroke-width="1.2" fill="none"/>
    </g>`;
  }

  function landscape(width,gap) {
    const mobile = width<540;
    const anchor = gap/2;
    const outer = Math.min(410,width/2-72);
    // 全景仅绘制一份，最高点置于站名间隙，中间为选中站牌留白。
    const blockData=[
      [-598,90,22,1],[-571,73,22,2],[-540,94,18,0],[-509,101,28,1],
      [-347,95,18,2],[-322,81,30,0],[-287,72,20,1],[-263,96,19,2],
      [-211,88,26,1],[-180,72,24,0],[-156,91,16,2],
      [-33,82,16,2],[-11,94,21,0],[8,80,18,1],[29,56,23,2],
      [112,71,21,1],[130,61,23,0],[158,81,17,2],[178,93,26,1],[208,109,19,1],
      [269,89,25,0],[304,71,16,2],[324,97,25,1],
      [481,93,21,1],[518,72,26,0],[540,85,24,2],[568,69,19,0]
    ];
    const middle = blockData.filter(([x])=>Math.abs(x)<width/2+40)
      .map(([x,y,w,k])=>tower(x*(mobile ? .78:1),y,w*(mobile ? .82:1),k)).join('');
    const sunX=mobile?-110:-245;
    return `<svg class="land" width="${width}" height="354" viewBox="${-width/2} -32 ${width} 354" aria-hidden="true">
      <defs>
        <linearGradient id="facade" x2=".16" y2="1">
          <stop stop-color="var(--city1)"/><stop offset="1" stop-color="var(--city0)"/>
        </linearGradient>
        <linearGradient id="steelFace" x2=".9" y2=".4">
          <stop stop-color="var(--landmark)"/><stop offset=".6" stop-color="var(--city1)"/>
          <stop offset="1" stop-color="var(--facet)"/>
        </linearGradient>
        <linearGradient id="zunFace">
          <stop stop-color="var(--facet)"/><stop offset=".34" stop-color="var(--landmark)"/>
          <stop offset=".72" stop-color="var(--city1)"/><stop offset="1" stop-color="var(--landmark)"/>
        </linearGradient>
        <linearGradient id="mist" x2="0" y2="1">
          <stop stop-color="var(--horizon)" stop-opacity="0"/><stop offset="1" stop-color="var(--horizon)" stop-opacity=".55"/>
        </linearGradient>
        <radialGradient id="halo"><stop stop-color="var(--sun)" stop-opacity=".55"/><stop offset="1" stop-color="var(--sun)" stop-opacity="0"/></radialGradient>
        <pattern id="office" width="21" height="24" patternUnits="userSpaceOnUse">
          <path d="M0 2h21M0 8h21M0 14h21M0 20h21" stroke="var(--shine)" stroke-width="2.1" stroke-dasharray="4 3" opacity=".38"/>
          <path d="M0 2h4M7 8h4M14 20h4M0 20h4" stroke="var(--lit)" stroke-width="1.8"/>
        </pattern>
        <pattern id="ribs" width="4" height="23" patternUnits="userSpaceOnUse">
          <path d="M1 0v23" stroke="var(--shine)" stroke-width="1" opacity=".65"/>
          <path d="M0 1h4" stroke="var(--lit)" stroke-width=".8"/>
        </pattern>
        <pattern id="louvers" width="16" height="16" patternUnits="userSpaceOnUse">
          <path d="M0 1h16M0 5h16M0 9h16M0 13h16" stroke="var(--shine)" stroke-width=".9" opacity=".7"/>
          <path d="M4 5h7M0 13h4" stroke="var(--lit)" stroke-width="1"/>
        </pattern>
        <g id="wisp" fill="var(--cloud)">
          <path d="M0 0Q6-4 25-3Q32-8 43-7Q56-20 76-12Q84-11 88-7Q101-9 106-4Q132-5 149 0Z"/>
          <path d="M-12 3Q9 1 56 3L15 4ZM76 4Q109 2 159 4Z"/>
        </g>
        <g id="elm">
          <path d="M-1 0l.4-14 -5-5 6 4 5-7-4 9L1 0" fill="var(--trunk)"/>
          <path d="M-6-8C-19-9-19-24-11-26C-8-38 6-38 9-29C20-27 21-14 11-11Q2-5-6-8" fill="currentColor"/>
          <path d="M-14-16Q-18-23-9-26Q-5-39 6-31Q0-30-1-23Q-10-25-14-16" fill="var(--shine)" opacity=".38"/>
        </g>
        <g id="poplar">
          <path d="M-1 0v-23h2V0" fill="var(--trunk)"/>
          <path d="M0-10C-15-10-9-29-6-39Q-1-58 4-43C8-33 16-11 0-10Z" fill="currentColor"/>
          <path d="M-8-18Q-11-28-4-44L0-48Q-4-34-2-31Z" fill="var(--shine)" opacity=".3"/>
        </g>
      </defs>
      <circle cx="${sunX}" cy="62" r="68" fill="url(#halo)"/>
      <circle cx="${sunX}" cy="62" r="${mobile?12:17}" fill="var(--sun)"/>
      <g class="stars" fill="var(--sun)">
        ${repeat(58,i=>`<circle cx="${(i*317)%1152-576}" cy="${i*i*19%70+3}" r="${.4+(i%3)*.27}" opacity="${.35+(i%4)*.14}"/>`)}
      </g>
      <g opacity=".78">
        <use href="#wisp" transform="translate(-596 54) scale(.93 .68)"/>
        <use href="#wisp" transform="translate(-390 36) scale(.62 .52)"/>
        <use href="#wisp" transform="translate(-279 76) scale(.78 .5)"/>
        <use href="#wisp" transform="translate(-152 72) scale(.48 .28)"/>
        <use href="#wisp" transform="translate(1 65) scale(.72 .67)"/>
        <use href="#wisp" transform="translate(161 52) scale(.73 .61)"/>
        <use href="#wisp" transform="translate(391 38) scale(1.14 .63)"/>
      </g>
      <g class="swifts" fill="none" stroke="var(--landmark)" stroke-linecap="round" stroke-width="1.3">
        <path d="M-317 57q5-1 8 3q3-5 8-5M-292 50q4 0 6 3q2-4 6-4M-301 65q3-1 5 2q1-3 5-4"/>
        <path d="M205 65q4-1 7 3q1-5 7-5M220 57q4-1 5 2q2-3 6-3"/>
      </g>
      <path d="M-600 97L-546 78l12 2 28-11 16 2 28-10 21 10 22 1 33 12 21-3 59 17 62-13 28 3 27-8 45 14 86-9 42 18 104-9 42 4 65-25 18 5 23-10 16 2 17-6 40 11 52-18 14 5 24-6 36 19 27-4 46 21 28-8 76 22V150H-600Z" fill="var(--hill)" opacity=".65"/>
      <path d="M-600 95q43-30 108-4t102 8q57-25 98-6t98 14q92-20 211 4t200-9q43-31 100-14t84 1q50-11 90 4t109 6v47H-600Z" fill="var(--city0)" opacity=".8"/>
      <g opacity=".48" fill="var(--city1)">
        ${repeat(87,i=>`<path d="M${i*14-605} 148v-${36+(i*71)%24}h${10+(i*13)%16}V148Z"/>`)}
      </g>
      <g opacity=".87">${middle}</g>
      <g transform="translate(${-anchor} 40) scale(${mobile ? .73:.92} .94)">${cctv()}</g>
      <g transform="translate(${anchor} 16) scale(${mobile ? .83:1} 1)">${zun()}</g>
      ${width>=850 ? `<g transform="translate(${-outer} 50) scale(.95)">${temple()}</g>
      <g transform="translate(${outer} 57) scale(.91)">${soho()}</g>`:''}
      ${width>=540 ? `<g transform="translate(250 12)">${tvTower()}</g>`:''}
      <path d="M-600 94h1200v52H-600Z" fill="url(#mist)"/>
      <g opacity=".92">
        ${repeat(39,i=>tower(i*31-610,107+i*17%20,18+i*7%18,i%3))}
      </g>
      ${repeat(63,i=>{
        const h=.47+(i*13+i*i*3)%49/100;
        const tree=[2,3,9].includes(i%15) ? 'poplar':'elm';
        return `<use href="#${tree}" transform="translate(${i*19-590+i*7%9} 151) scale(${i%2?-h:h} ${h})" color="var(--leaf${(i*7%11)%3})"/>`;
      })}
      <path d="M-600 179H600v144H-600Z" fill="var(--ground)"/>
      <path d="M-600 268H600v28H-600Z" fill="var(--road)"/>
      <path d="M-600 268H600M-600 296H600" stroke="var(--shine)" stroke-width="2"/>
      <path d="M-600 283H600" stroke="var(--glass)" stroke-width="1.5" stroke-dasharray="20 12"/>
      ${repeat(67,i=>`<use href="#elm" transform="translate(${i*18-600+i*13%9} 331) scale(${(i%2?-1:1)*(.54+i*23%50/100)} ${.38+(i*7+i*i*3)%45/100})" color="var(--leaf${i%3})"/>`)}
    </svg>`;
  }

  function bridge(width,gap,start,count) {
    return `<svg aria-hidden="true" class="viaduct" width="${width}" height="288">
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
        <g id="support" transform="translate(0 32)">
          <path d="M-12 223l16-8h65l-16 8Z" fill="#18314b" opacity=".15"/>
          <path d="M-22 190h44l-14 14v19H-9v-19Z" fill="var(--concrete)"/>
          <path d="M8 223v-19l14-14h12l-14 14v14Z" fill="var(--shade)"/>
        </g>
      </defs>
      ${repeat(count*2-1,i=>`<use href="#support" x="${start+i*gap/2}"/>`)}
      <path d="M0 106h${width}v124H0Z" fill="var(--concrete)"/>
      <path d="M0 109h${width}v105H0Z" fill="var(--shade)"/>
      <use href="#rails" y="110"/><use href="#rails" y="196"/>
      <path d="M0 220h${width}" stroke="var(--edge)" stroke-width="4"/>
      <path d="M0 228h${width}" stroke="var(--shade)" stroke-width="5"/>
      <path d="M0 181h${width}v5H0Z" fill="var(--steel)"/>
      <path d="M0 135h${width}v46H0Z" fill="var(--platform)"/>
      <path d="M0 138h${width}M0 178h${width}" stroke="#e3ae52" opacity=".72" stroke-width="1.5"/>
      <path d="M0 158h${width}" stroke="var(--line)" stroke-width="3"/>
    </svg>`;
  }

  // 斜面车头朝右，平尾用竖向红灯收口。反向运行时整车镜像。
  const carriage = `<svg viewBox="0 0 116 42" aria-hidden="true">
    <ellipse cx="58" cy="36" rx="54" ry="4" fill="#142235" opacity=".24"/>
    <path d="M10 29h96l-7 7H17Z" fill="#273f51"/>
    ${repeat(4,i=>`<g transform="translate(${[20,46,70,96][i]} 35)">
      <circle r="3.4" fill="#142738"/><circle r="1.6" fill="#849aa6"/>
    </g>`)}
    <path d="M2 13Q2 10 5 8L11 4Q13 3 17 3H93Q101 3 106 10L114 23Q116 28 110 31L102 34H8Q2 34 2 28Z" fill="#eaf3f7" stroke="#617f93"/>
    <path d="M3 11L12 4H93Q100 4 103 8L92 11Z" fill="#fbfeff"/>
    <path d="M17 9l5-4h24l-5 4ZM64 9l5-4h20l-5 4Z" fill="#b5cbd6"/>
    <path d="M23 6h18m30 0h14" stroke="#8199a5"/>
    <path d="M6 12H93L102 24H6Z" fill="#18364e"/>
    <path d="M6 24H102L114 22V27L103 30H6Z" fill="currentColor"/>
    <path d="M7 32H101L112 29L102 34H8Z" fill="#aec5d0"/>
    ${repeat(2,i=>`<g transform="translate(${i*46} 0)">
      <path d="M10 14h10v8H10Zm26 0h10v8H36Z" fill="#688da1"/>
      <path d="M21 12h14v21H21Z" fill="#cfdee5" stroke="#7892a3" stroke-width=".7"/>
      <path d="M23 14h4v8h-4Zm6 0h4v8h-4Z" fill="#1e394f"/>
      <path d="M21 24h14v6H21Z" fill="currentColor"/>
      <path d="M28 12v21" stroke="#476677" stroke-width=".65"/>
    </g>`)}
    <path d="M48 11l9-8h5l-8 8v23h-6Z" fill="#324959"/>
    <path d="M50 12v21M52 12v21" stroke="#617a89" stroke-width=".8"/>
    <path d="M92 12L103 7Q109 13 114 22L101 25Z" fill="#0d2539"/>
    <path d="M96 13l7-4 6 10-7 2Z" fill="#547d95"/>
    <path d="M96 13l7-4 2 3-7 4Z" fill="#b8dbea"/>
    <path d="M104 27l7-2" stroke="#fff9be" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M8 8Q2 9 2 14V28Q2 34 9 34L11 31Q8 30 8 27Z" fill="#91adbe" stroke="#567587" stroke-width=".9"/>
    <rect x="2" y="16" width="7" height="13" rx="2.5" fill="#23394b"/>
    <rect x="3.5" y="19" width="4" height="8" rx="1.6" fill="#ff4945"/>
  </svg>`;
  return { landscape, bridge, carriage };
})();
