// 만드는 중에만 쓰는 흉내 퀘스트 3 (iwer). 주소 끝에 ?emu
import { metaQuest3, XRDevice } from 'iwer';

export function installEmulator(): void {
  const device = new XRDevice(metaQuest3);
  device.installRuntime({ forceInstall: true });
  device.primaryInputMode = 'hand';
  device.position.set(0, 1.18, 0);
  device.hands.left!.position.set(-0.35, 0.6, -0.05);
  device.hands.right!.position.set(0.35, 0.6, -0.05);
  Object.assign(window, { device });
}
