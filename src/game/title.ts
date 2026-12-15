import '@fontsource-variable/inter-tight'

export function logo() {
  return `<span class="logotype">Plot<svg aria-hidden="true" viewBox="0 0 76 72" fill="none">
 <path d="M7 6V64H70" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
 <path d="M9 49Q20 15 39 18T68 47" stroke="var(--word2,#0876de)" stroke-width="8" stroke-linecap="round"/>
 <circle cx="36" cy="18" r="9" fill="#ffcc20" stroke="currentColor" stroke-width="4"/></svg><br>Twist</span>`
}
export function scenery() {
  return `<div class="scenery" aria-hidden="true">
 <svg class="sketches" viewBox="0 0 1440 900" preserveAspectRatio="none">
 <g fill="none" stroke-linecap="round" stroke-linejoin="round">
 <g stroke="var(--pencil)" stroke-width="3" opacity=".65">
 <path d="M118 277l1-139 -7 14m7-14 6 15M87 243l152-2 -11-6m11 6 -12 7M107 257Q170 82 218 243" />
 <path stroke-dasharray="4 8" d="M165 177v65"/>
 <path d="M1208 234l141-13 -12-5m12 5 -10 9M1235 264l-12-118 -5 11m5-11 8 9M1197 235Q1210 269 1232 229T1286 226T1347 212"/>
 <path d="M280 787c48 15 74-45 110-22 39 25 53-2 68-14l-12 1m12-1 -4 14M1003 777l117 24M1009 785l94 20"/>
 </g>
 <g stroke-width="3.6" stroke-dasharray="10 12">
 <path d="M400 421Q268 240 504 190" stroke="#1888de"/>
 <path d="M1046 413Q1177 208 949 157" stroke="#f35245"/>
 </g>
 <g stroke-width="5"><path d="M485 182l21 7 -17 15" stroke="#1888de"/><path d="M963 145l-18 12 17 15" stroke="#f35245"/></g>
 <g stroke="var(--pencil)" stroke-width="3">
 <path d="M80 369l20 16m-18 1 16-20M397 94l13 13m1-15 -15 16M1217 754l15 17m0-17 -16 16M1044 82l16 16m-17 1 18-18"/>
 <path d="M83 705h18m-9-10v20M1333 313h14m-7-8v16M983 664h20m-10-10v20M455 594h18m-9-10v20"/>
 </g>
 <g stroke="#18293f" stroke-width="3.5" fill="#ffdb3b"><path d="M279 235l6 16 16 5 -16 6 -6 17 -6-17 -16-6 16-5Z"/><path d="M1170 245l5 14 14 5 -14 6 -5 14 -6-14 -13-6 13-5Z"/><path d="M424 705l6 14 14 6 -14 4 -6 14 -4-14 -15-4 15-6Z"/><path d="M1318 653l5 16 16 5 -16 5 -5 16 -6-16 -15-5 15-5Z"/></g>
 </g>
 </svg>
 <span class="eq eq1">y = −x² + c</span><span class="eq eq2">sin(x)</span>
 <span class="eq eq3">f(x) = mx + b</span><span class="eq eq4">π</span>
 ${['blue', 'red']
   .map(
     (t) => `<div class="island ${t}">
 <img class="rock" alt="" src="./rock-${t}.png"><div class="ground"></div>
 <img class="hero" fetchpriority="high" alt="" src="./${t}.png"></div>`,
   )
   .join('')}
 </div>`
}
