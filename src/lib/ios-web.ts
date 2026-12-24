import {
  NiimbotBluetoothClient,
  type ConnectionInfo,
  type NiimbotBluetoothClientConnectOptions,
} from "@mmote/niimbluelib";

export const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** Bluetooth-dienst van Niimbot-printers. */
const SERVICE = "e7810a71-73ae-499d-8c15-faa9aef0c3f2";
const CONNECT_TIMEOUT = 30_000;

/**
 * Voor iPhone-browsers die Web Bluetooth zelf toevoegen, zoals Bluetooth Browser en Bluefy.
 * Met de lange filterlijst van niimbluelib toont Bluefy volgens gebruikers geen toestellen;
 * daarom vragen we alle toestellen op en kiest de gebruiker zelf de printer.
 */
export class IosWebClient extends NiimbotBluetoothClient {
  override async connect(options?: NiimbotBluetoothClientConnectOptions): Promise<ConnectionInfo> {
    const authorizedDevice =
      options?.authorizedDevice ??
      (await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: [SERVICE] }));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        authorizedDevice.gatt?.disconnect();
        reject(new Error(`No answer from ${authorizedDevice.name ?? "device"} within ${CONNECT_TIMEOUT / 1000} s`));
      }, CONNECT_TIMEOUT);
    });
    try {
      return await Promise.race([super.connect({ authorizedDevice }), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}
