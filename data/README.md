# Raw data

The raw files are not committed (see `.gitignore`). They are only needed to **retrain**; the UI and analyses use `exports/`.

Put the 8 official gzip files here:

```
data/raw/fashion/  train-images-idx3-ubyte.gz  train-labels-idx1-ubyte.gz
                   t10k-images-idx3-ubyte.gz   t10k-labels-idx1-ubyte.gz
data/raw/mnist/    (same four names)
```

- Fashion-MNIST: https://github.com/zalandoresearch/fashion-mnist (folder `data/fashion`)
- MNIST: any mirror of the original files; check the MD5 below

| File | Fashion-MNIST MD5 | MNIST MD5 |
|---|---|---|
| train-images | 8d4fb7e6c68d591d4c3dfef9ec88bf0d | f68b3c2dcbeaaa9fbdd348bbdeb94873 |
| train-labels | 25c81989df183df01b3e8a0aad5dffbe | d53e105ee54ea40749a09fcbcd1e9432 |
| t10k-images | bef4ecab320f06d8554ea6380940ec79 | 9fb629c4189551a2d022fa330f9573f3 |
| t10k-labels | bb300cfdad3c16e7a12a480ee83cd310 | ec29112dd5afa0611ce80d1b7f02629c |
