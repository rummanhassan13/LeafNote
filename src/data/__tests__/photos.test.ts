import * as ImagePicker from 'expo-image-picker';

import { pickPlantPhoto, PhotoPermissionError, resizeFor } from '../photos';

const ops: string[] = [];

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: jest.fn(() => {
      const ctx: { resize: jest.Mock; renderAsync: jest.Mock } = {
        resize: jest.fn((size: object) => {
          ops.push(`resize:${JSON.stringify(size)}`);
          return ctx;
        }),
        renderAsync: jest.fn(async () => ({
          width: 3000,
          height: 4000,
          saveAsync: jest.fn(async (o: { compress: number }) => {
            ops.push(`save:${o.compress}`);
            return { uri: 'file:///cache/out.jpg', width: 768, height: 1024, base64: 'QUJD' };
          }),
        })),
      };
      return ctx;
    }),
  },
}));

jest.mock('expo-file-system', () => {
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    create() {}
  }
  class File extends Directory {
    copySync(dest: { uri: string }) {
      ops.push(`copy:${dest.uri.split('/').slice(0, -1).join('/')}`);
    }
  }
  return { Directory, File, Paths: { document: { uri: 'file:///docs' } } };
});

const picker = ImagePicker as jest.Mocked<typeof ImagePicker>;

beforeEach(() => {
  ops.length = 0;
});

it('computes the resize target for the long edge', () => {
  expect(resizeFor(4000, 3000)).toEqual({ width: 1024 });
  expect(resizeFor(3000, 4000)).toEqual({ height: 1024 });
  expect(resizeFor(800, 600)).toBeNull();
  expect(resizeFor(0, 0)).toBeNull();
});

it('returns null when the user cancels', async () => {
  picker.launchImageLibraryAsync.mockResolvedValueOnce({ canceled: true, assets: null });
  await expect(pickPlantPhoto('library')).resolves.toBeNull();
});

it('throws a permission error when the camera is denied', async () => {
  picker.requestCameraPermissionsAsync.mockResolvedValueOnce({ granted: false } as never);
  await expect(pickPlantPhoto('camera')).rejects.toBeInstanceOf(PhotoPermissionError);
});

it('resizes, compresses and persists into the documents directory', async () => {
  picker.launchCameraAsync.mockResolvedValueOnce({
    canceled: false,
    assets: [{ uri: 'file:///tmp/raw.jpg', width: 3000, height: 4000 } as ImagePicker.ImagePickerAsset],
  });
  const photo = await pickPlantPhoto('camera');
  expect(photo).toMatchObject({ base64: 'QUJD', mimeType: 'image/jpeg' });
  expect(photo!.uri).toMatch(/^file:\/\/\/docs\/photos\/plant_.+\.jpg$/);
  expect(ops).toEqual(['resize:{"height":1024}', 'save:0.7', 'copy:file:///docs/photos']);
});
