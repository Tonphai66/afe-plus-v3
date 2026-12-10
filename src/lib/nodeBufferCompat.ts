import bufferModule from 'buffer';

const bufWithLegacy = bufferModule as typeof bufferModule & {
  SlowBuffer?: typeof Buffer;
};

if (!bufWithLegacy.SlowBuffer) {
  bufWithLegacy.SlowBuffer = Buffer;
}
