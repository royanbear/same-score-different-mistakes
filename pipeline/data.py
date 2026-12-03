"""Loading, splitting, stable IDs and the controlled training-data manipulations."""
import gzip
import numpy as np

from config import DATASETS, SEED, VAL_FRACTION


def _read_idx(path):
    with gzip.open(path, "rb") as f:
        data = f.read()
    magic = int.from_bytes(data[0:4], "big")
    ndim = magic & 0xFF
    dims = [int.from_bytes(data[4 + 4 * i: 8 + 4 * i], "big") for i in range(ndim)]
    return np.frombuffer(data, dtype=np.uint8, offset=4 + 4 * ndim).reshape(dims)


def load_dataset(name):
    d = DATASETS[name]["dir"]
    return {
        "x_train": _read_idx(d / "train-images-idx3-ubyte.gz"),
        "y_train": _read_idx(d / "train-labels-idx1-ubyte.gz").astype(np.int64),
        "x_test": _read_idx(d / "t10k-images-idx3-ubyte.gz"),
        "y_test": _read_idx(d / "t10k-labels-idx1-ubyte.gz").astype(np.int64),
    }


def stratified_split(y, frac=VAL_FRACTION, seed=SEED):
    """Return (train_idx, val_idx) into the official training set."""
    rng = np.random.default_rng(seed)
    tr, va = [], []
    for c in np.unique(y):
        idx = rng.permutation(np.where(y == c)[0])
        k = int(round(len(idx) * frac))
        va.append(idx[:k])
        tr.append(idx[k:])
    return np.sort(np.concatenate(tr)), np.sort(np.concatenate(va))


def test_ids(dataset_name, n):
    """Stable sample IDs: official test-set position, zero padded."""
    return [f"{dataset_name}-test-{i:05d}" for i in range(n)]


def apply_manipulation(x, y, manip, seed):
    """Apply a training-split manipulation. Returns (x, y, log dict).

    Only the training split is changed; validation and test stay untouched.
    """
    if manip is None:
        return x, y, {"type": None}
    rng = np.random.default_rng(seed)
    if manip["type"] == "remove_class":
        c, frac = manip["cls"], manip["fraction"]
        idx_c = np.where(y == c)[0]
        n_drop = int(round(len(idx_c) * frac))
        drop = rng.choice(idx_c, n_drop, replace=False)
        keep = np.setdiff1d(np.arange(len(y)), drop)
        return x[keep], y[keep], {"type": "remove_class", "cls": c, "fraction": frac,
                                  "class_count_before": int(len(idx_c)),
                                  "removed": int(n_drop)}
    if manip["type"] == "flip_pair":
        a, b = manip["pair"]
        frac = manip["fraction"]
        y = y.copy()
        log = {"type": "flip_pair", "pair": [a, b], "fraction": frac}
        for src, dst in ((a, b), (b, a)):
            idx = np.where(y == src)[0]          # computed before any flips land
            n = int(round(len(idx) * frac))
            chosen = rng.choice(idx, n, replace=False)
            log[f"flipped_{src}_to_{dst}"] = int(n)
            log[f"_idx_{src}_to_{dst}"] = chosen
        for src, dst in ((a, b), (b, a)):
            y[log.pop(f"_idx_{src}_to_{dst}")] = dst
        return x, y, log
    raise ValueError(manip["type"])


def make_audit_labels(y_test, n, n_classes, seed):
    """Pick n test items and give each a different, random recorded label."""
    rng = np.random.default_rng(seed)
    idx = np.sort(rng.choice(len(y_test), n, replace=False))
    new = []
    for i in idx:
        choices = [c for c in range(n_classes) if c != y_test[i]]
        new.append(int(rng.choice(choices)))
    y_audit = y_test.copy()
    y_audit[idx] = new
    return y_audit, idx
