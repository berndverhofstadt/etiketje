import { BleClient } from "@capacitor-community/bluetooth-le";
import {
  ConnectEvent,
  ConnectResult,
  DisconnectEvent,
  NiimbotAbstractClient,
  RawPacketSentEvent,
  Utils,
  type ConnectionInfo,
} from "@mmote/niimbluelib";

interface Channel {
  device: string;
  service: string;
  characteristic: string;
}

/**
 * Bluetooth via iOS of Android zelf, want de webweergave op iPhone kent geen Web Bluetooth.
 * Gebaseerd op NiimbotCapacitorBleClient uit niimbluelib 0.49 (MIT, MultiMote).
 */
export class NativeBleClient extends NiimbotAbstractClient {
  private channel?: Channel;

  async connect(): Promise<ConnectionInfo> {
    await this.disconnect();
    await BleClient.initialize({ androidNeverForLocation: true });
    if (!(await BleClient.isEnabled())) throw new Error("Bluetooth is not enabled");

    const { deviceId: device, name } = await BleClient.requestDevice();
    await BleClient.connect(device, () => this.closed());
    try {
      await BleClient.discoverServices(device);
      for (const s of await BleClient.getServices(device)) {
        const c = s.characteristics.find((x) => x.properties.notify && x.properties.writeWithoutResponse);
        // Korte UUID's zijn standaarddiensten zoals de batterij, niet het printkanaal.
        if (s.uuid.length >= 5 && c) {
          this.channel = { device, service: s.uuid, characteristic: c.uuid };
          break;
        }
      }
      if (!this.channel) throw new Error("Suitable device characteristic not found");
      const { service, characteristic } = this.channel;
      await BleClient.startNotifications(device, service, characteristic, (v) => this.processRawPacket(v));
      await this.negotiateAndGetPrinterInfo();
    } catch (e) {
      this.channel = undefined;
      await BleClient.disconnect(device).catch(() => {});
      throw e;
    }

    const info = { deviceName: name, result: this.printerInfo.connectResult ?? ConnectResult.FirmwareErrors };
    this.emit("connect", new ConnectEvent(info));
    return info;
  }

  private closed(): void {
    if (!this.channel) return;
    this.channel = undefined;
    this.stopHeartbeat();
    this.emit("disconnect", new DisconnectEvent());
  }

  async disconnect(): Promise<void> {
    this.stopHeartbeat();
    if (!this.channel) return;
    await this.waitPacketExchangesFinish();
    const { device } = this.channel;
    this.closed();
    await BleClient.disconnect(device);
  }

  isConnected(): boolean {
    return this.channel !== undefined;
  }

  async sendRaw(data: Uint8Array, force?: boolean): Promise<void> {
    const send = async () => {
      if (!this.channel) throw new Error("Channel is closed");
      const { device, service, characteristic } = this.channel;
      await Utils.sleep(this.packetIntervalMs);
      await BleClient.writeWithoutResponse(
        device,
        service,
        characteristic,
        new DataView(data.buffer, data.byteOffset, data.byteLength),
      );
      this.emit("rawpacketsent", new RawPacketSentEvent(data));
    };
    await (force ? send() : this.mutex.runExclusive(send));
  }

  getType(): string {
    return "native-ble";
  }
}
