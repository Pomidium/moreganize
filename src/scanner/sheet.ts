import { validSheet, whitePoint, shade, inkRow } from '../../kernel/policy.generated.ts';
import type { Corners, Pixels } from './scan.ts';

export function usable(c: Corners) {
  if (c.length !== 4) return false;
  let shortest = Infinity, area = 0, clockwise = true;
  for (let i=0; i<4; i++) {
    const [x,y]=c[i], [u,v]=c[(i+1)%4], [a,b]=c[(i+2)%4];
    shortest = Math.min(shortest,(u-x)**2+(v-y)**2);
    area += x*v-y*u;
    if ((u-x)*(b-v)-(v-y)*(a-u)<=0) clockwise=false;
  }
  return validSheet(clockwise,shortest,Math.abs(area));
}

// Estimate the local paper brightness, not the average ink density. Sample every
// other pixel; interpolate the tile estimates to avoid visible grid boundaries.
// Shared RGB gain preserves colored marks; limit gain in dark illustrations.
export function evenPaper({width:w,height:h,data}:Pixels) {
  if (!w || !h || w>5000 || h>5000 || data.length!==w*h*4) throw Error('Invalid page dimensions.');
  const cols=Math.ceil(w/64), rows=Math.ceil(h/64);
  const grid = new Float32Array(cols*rows), hist = new Uint32Array(256);
  for (let j=0;j<rows;j++) for (let i=0;i<cols;i++) {
    hist.fill(0);
    let count=0;
    for (let y=Math.floor(j*h/rows);y<Math.floor((j+1)*h/rows);y+=2) {
      for (let x=Math.floor(i*w/cols);x<Math.floor((i+1)*w/cols);x+=2) {
        const k=(y*w+x)*4;
        hist[(data[k]*3+data[k+1]*6+data[k+2]) / 10 | 0]++; count++;
      }
    }
    grid[j*cols+i]=whitePoint(hist,count);
  }
  // Horizontal interpolation is shared across every scanline in a tile band.
  const lines = Array.from({length:rows},(_,j)=>{
    const line = new Uint32Array(w);
    for (let x=0;x<w;x++) {
      const distance=Math.max(0,2*x*cols-w), left=Math.floor(distance/(2*w)), right=Math.min(left+1,cols-1);
      line[x]=shade(grid[j*cols+left],grid[j*cols+right],distance-left*2*w,2*w);
    }
    return line;
  });
  for (let y=0;y<h;y++) {
    const distance=Math.max(0,2*y*rows-h), top=Math.floor(distance/(2*h)), bottom=Math.min(top+1,rows-1);
    const row=data.subarray(y*w*4,(y+1)*w*4);
    if (inkRow(row,lines[top],lines[bottom],distance-top*2*h,2*h,2*w)!==w) throw Error('Invalid paper brightness.');
  }
}
