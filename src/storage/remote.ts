/**
 * Удалённое хранилище (этап 3). Сейчас не используется: всё живёт в браузере.
 * Реализация для Яндекс Диска (или прокси) подключится сюда, не трогая остальной код.
 */
export interface RemoteFile { path: string; md5: string; modified: string }

export interface RemoteStore {
  list(prefix: string): Promise<RemoteFile[]>;
  download(path: string): Promise<string>;
  upload(path: string, body: string): Promise<void>;
}
