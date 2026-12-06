# Shirt 07910 — the MLP assigns a high score to T-shirt/top

**Author-selected case.** The recorded Fashion-MNIST label for `fmnist-test-07910` is Shirt. Model A (CNN) predicts Shirt with a top-class score of **0.5373**. Model B (MLP) predicts T-shirt/top with **0.9880**.

## Reproduce the selection

1. Open the dashboard, select **Fashion-MNIST (Natural Errors)**, and choose **Reset All**.
2. In the Shirt row of the class overview, select **Only A Correct**. The gallery contains **93** images.
3. Sort by **Highest confidence among incorrect predictions**. Open the **third** card and confirm its sample ID. The scatterplot coordinates are (0.5373, 0.9880), in CNN, MLP order. Each score belongs to that model's own predicted class.

![Detail panel for 07910 showing the image and both models' class scores](screenshots/fmnist-test-07910.png)

## What the case shows

In the MLP confusion matrix, the recorded Shirt / predicted T-shirt/top cell contains **173** images. For **70** of them, the CNN predicts Shirt. This is the reverse of the [04803 example](fmnist-test-04803.md). Here the MLP assigns the higher score to its incorrect prediction.

The recorded label defines correctness in this comparison. This image leaves open whether the pictured garment would be ambiguous to a human reviewer. Further examples would be needed to characterize how often that happens. See the [frozen Fashion-MNIST predictions](https://github.com/royanbear/same-score-different-mistakes/blob/e2ba9eef1784694878e0021145379746859cc8fb/exports/fmnist_natural/predictions.json).
