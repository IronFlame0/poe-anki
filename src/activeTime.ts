// Count foreground time between interactions, ignoring idle tails.
export class ActiveTime {
  private since?: number;
  private elapsed=0;
  constructor(private idleMs=45000) {}
  reset(now:number,visible:boolean) {
    this.elapsed=0;
    this.since=visible?now:undefined;
  }
  tick(now:number,visible:boolean) {
    if(this.since!==undefined) this.elapsed+=Math.max(0,Math.min(this.idleMs,now-this.since));
    this.since=visible?now:undefined;
    return Math.round(this.elapsed);
  }
}
