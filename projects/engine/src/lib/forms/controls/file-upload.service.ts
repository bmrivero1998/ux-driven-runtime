import { text } from '../../i18n/i18n';
import { FileUploadConfig } from '../../models/form-field-mapping.model';

/**
 * Toda la lógica de validación de archivos (tamaño, tipo, cantidad) vivía
 * como métodos privados sueltos dentro del componente. Aquí queda aislada,
 * pura y testeable con objetos File simulados.
 */
export class FileUploadService {
  validateFiles(files: File[], config: FileUploadConfig = {}): string[] {
    const errors: string[] = [];

    files.forEach((file) => {
      if (config.maxSize && file.size > config.maxSize) {
        errors.push(text('file.tooBig', { name: file.name, size: this.formatBytes(config.maxSize) }));
      }
      if (config.accept && !this.checkFileType(file, config.accept)) {
        errors.push(text('file.wrongType', { name: file.name, accept: config.accept }));
      }
    });

    if (config.maxCount && files.length > config.maxCount) {
      errors.push(text('file.tooMany', { n: config.maxCount }));
    }

    return errors;
  }

  checkFileType(file: File, accept: string): boolean {
    const types = accept.split(',').map((t) => t.trim().toLowerCase());
    return types.some((type) => {
      if (type.startsWith('.')) return file.name.toLowerCase().endsWith(type);
      if (type.endsWith('/*')) return file.type.startsWith(type.replace('/*', ''));
      return file.type === type;
    });
  }

  formatBytes(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
  }
}