import { expect,it } from 'vitest';
import { ActiveTime } from './activeTime';
it('исключает фон и ограничивает паузы между действиями',()=>{
  const timer=new ActiveTime();
  timer.reset(0,true);
  expect(timer.tick(1300,true)).toBe(1300);
  timer.tick(2300,false);
  timer.tick(80000,false);
  expect(timer.tick(90000,true)).toBe(2300);
  expect(timer.tick(200000,true)).toBe(47300);
  timer.reset(201000,true);
  expect(timer.tick(201100,true)).toBe(100);
});
