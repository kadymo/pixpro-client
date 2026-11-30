import { Pipe, PipeTransform, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ImageService } from './image.service';

@Pipe({ name: 'imageSource', standalone: true })
export class ImageSourcePipe implements PipeTransform {
  private readonly images = inject(ImageService);

  transform(source: string): Observable<string | null> {
    return this.images.imageSource(source);
  }
}
