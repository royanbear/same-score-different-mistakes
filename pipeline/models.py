"""Model A (PyTorch CNN) and model B (scikit-learn MLP), each tuned on validation data only."""
import copy
import itertools
import time

import numpy as np
import torch
import torch.nn as nn
from sklearn.neural_network import MLPClassifier

from config import CNN_GRID, MLP_GRID, SEED


class SmallCNN(nn.Module):
    def __init__(self, n_classes=10):
        super().__init__()
        self.features = nn.Sequential(
            nn.Conv2d(1, 32, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(32, 64, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
        )
        self.head = nn.Sequential(
            nn.Flatten(), nn.Linear(64 * 7 * 7, 128), nn.ReLU(), nn.Dropout(0.3),
            nn.Linear(128, n_classes),
        )

    def forward(self, x):
        return self.head(self.features(x))


def _to_tensor(x):
    return torch.from_numpy(x.astype(np.float32) / 255.0).unsqueeze(1)


@torch.no_grad()
def cnn_predict_proba(model, x, batch=1000):
    model.eval()
    xt = _to_tensor(x)
    out = [torch.softmax(model(xt[i:i + batch]), dim=1) for i in range(0, len(xt), batch)]
    return torch.cat(out).numpy()


def train_cnn(x_tr, y_tr, x_va, y_va, log):
    """Grid over learning rate; within each run keep the best epoch by val accuracy."""
    torch.set_num_threads(max(1, torch.get_num_threads()))
    best = {"val_acc": -1}
    trials = []
    xt, yt = _to_tensor(x_tr), torch.from_numpy(y_tr)
    for lr in CNN_GRID["lr"]:
        torch.manual_seed(SEED)
        g = torch.Generator().manual_seed(SEED)
        model = SmallCNN()
        opt = torch.optim.Adam(model.parameters(), lr=lr)
        lossf = nn.CrossEntropyLoss()
        for ep in range(1, CNN_GRID["max_epochs"] + 1):
            t0 = time.time()
            model.train()
            perm = torch.randperm(len(xt), generator=g)
            for i in range(0, len(xt), CNN_GRID["batch_size"]):
                b = perm[i:i + CNN_GRID["batch_size"]]
                opt.zero_grad()
                lossf(model(xt[b]), yt[b]).backward()
                opt.step()
            acc = float((cnn_predict_proba(model, x_va).argmax(1) == y_va).mean())
            trials.append({"lr": lr, "epoch": ep, "val_acc": round(acc, 4)})
            log(f"  CNN lr={lr} epoch={ep} val_acc={acc:.4f} ({time.time()-t0:.0f}s)")
            if acc > best["val_acc"]:
                best = {"val_acc": acc, "lr": lr, "epoch": ep,
                        "state": copy.deepcopy(model.state_dict())}
    model = SmallCNN()
    model.load_state_dict(best.pop("state"))
    return model, {"selected": best, "trials": trials}


def train_mlp(x_tr, y_tr, x_va, y_va, log):
    best = {"val_acc": -1}
    trials = []
    Xtr = x_tr.reshape(len(x_tr), -1).astype(np.float32) / 255.0
    Xva = x_va.reshape(len(x_va), -1).astype(np.float32) / 255.0
    for hidden, alpha in itertools.product(MLP_GRID["hidden_layer_sizes"], MLP_GRID["alpha"]):
        t0 = time.time()
        clf = MLPClassifier(hidden_layer_sizes=hidden, alpha=alpha,
                            max_iter=MLP_GRID["max_iter"], random_state=SEED,
                            batch_size=128, learning_rate_init=1e-3)
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")   # ConvergenceWarning at max_iter is expected
            clf.fit(Xtr, y_tr)
        acc = float((clf.predict(Xva) == y_va).mean())
        trials.append({"hidden": list(hidden), "alpha": alpha, "val_acc": round(acc, 4)})
        log(f"  MLP hidden={hidden} alpha={alpha} val_acc={acc:.4f} ({time.time()-t0:.0f}s)")
        if acc > best["val_acc"]:
            best = {"val_acc": acc, "hidden": list(hidden), "alpha": alpha, "model": clf}
    clf = best.pop("model")
    return clf, {"selected": best, "trials": trials}


def mlp_predict_proba(clf, x):
    return clf.predict_proba(x.reshape(len(x), -1).astype(np.float32) / 255.0)
