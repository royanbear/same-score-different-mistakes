# Shirt 04803 — the CNN assigns a high score to T-shirt/top

**Author-selected case.** The recorded Fashion-MNIST label for `fmnist-test-04803` is Shirt. Model A (CNN) predicts T-shirt/top with a top-class score of **0.9731**. Model B (MLP) predicts Shirt with **0.5344**.

## Reproduce the selection

1. Open the dashboard, select **Fashion-MNIST (Natural Errors)**, and choose **Reset All**.
2. In the Shirt row of the class overview, select **Only B Correct**. The gallery contains **144** images.
3. Sort by **Highest confidence among incorrect predictions**. Open the **second** card and confirm its sample ID. The scatterplot coordinates are (0.9731, 0.5344), in CNN, MLP order. Each score belongs to that model's own predicted class.

![Detail panel for 04803 showing the image and both models' class scores](screenshots/fmnist-test-04803.png)

## What the case shows

In the CNN confusion matrix, the recorded Shirt / predicted T-shirt/top cell contains **152** images. For **55** of them, the MLP predicts Shirt. The detail panel shows how strongly the two models scored their predictions on this member of the subset.

The image alone leaves the cause of the CNN error unresolved. The [opposite case](fmnist-test-07910.md) checks whether a high-scoring error on the same class pair also occurs in the MLP. Both examples use the [frozen Fashion-MNIST predictions](https://github.com/royanbear/same-score-different-mistakes/blob/e2ba9eef1784694878e0021145379746859cc8fb/exports/fmnist_natural/predictions.json).
